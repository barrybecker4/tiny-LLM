// See the network: draws the whole model, and lights it up with your story.

import type { Grid } from "../model/grid.ts";
import { WORDS } from "../model/words.ts";
import { blockOf, flowInto, passedAlong, rowOf, watch, type Activity, type Unit } from "./activity.ts";
import { buildAsker, type Asked } from "./asker.ts";
import { Diagram, FULL } from "./diagram.ts";
import { NOTABLE } from "./findings.ts";
import { explainOnHover, find, labelOf, make, percent } from "./page.ts";
import { openSession, savePlace } from "./session.ts";
import { buildStory } from "./story.ts";
import { best, inkFor, mostSeen } from "./thought.ts";
import { fetchModel, orExplain } from "./trained.ts";
import { numberRow, signed, weightBars, weightMap } from "./weights.ts";

const drawing = document.querySelector<SVGSVGElement>("#network")!;
const model = await orExplain(fetchModel());
let activity: Activity;
let diagram: Diagram | undefined;
/** The position of the word whose path we see. */
let at = 0;
let chosen: Unit | undefined;
/** Someone who opens this wants to see it for the next head, too. */
let isConnectionOpen = false;

function read(asked?: Asked): void {
  find("lab").hidden = !asked;
  if (!asked) return;
  activity = watch(model, asked.words);
  diagram ??= new Diagram(drawing, activity);
  buildStory(asked.words, (position) => { at = position; savePlace({ at }); draw(); });
  const { place } = openSession();
  at = place.at ?? asked.words.length - 1;
  if (place.head !== undefined) chosen = { kind: "head", layer: place.layer! - 1, index: place.head };
  draw();
}

function choose(unit?: Unit): void {
  chosen = unit;
  if (unit?.kind === "head") savePlace({ layer: unit.layer + 1, head: unit.index });
  else if (unit?.kind === "detector") savePlace({ layer: unit.layer + 1, head: undefined });
  else savePlace({ head: undefined });
  draw();
}

/** The stops of the tour through the network, from the bottom to the top, in the order of their buttons. */
const TOUR: (() => Unit | undefined)[] = [
  () => undefined, // The word that goes in
  () => TOUR_HEAD,
  () => {
    const { layer } = TOUR_HEAD;
    const [index] = mostSeen(rowOf(activity.layers[layer].firing, at), 1);
    return { kind: "detector", layer, index };
  },
  () => ({ kind: "word", layer: model.layers.length, index: WORDS.indexOf(best(rowOf(activity.peeks.at(-1)!, at), 1)[0].word) }),
];
const TOUR_HEAD: Unit = { kind: "head", layer: NOTABLE.secondStep.layer, index: NOTABLE.secondStep.head };

function goTo(stop: number): void {
  const unit = TOUR[stop]();
  choose(unit);
  if (!unit) drawInput();
  diagram!.scrollTo(unit);
}

function draw(): void {
  diagram!.draw(activity, at, chosen);
  find("network-title").textContent = `What happens at “${wordAt(at)}”`;
  find("whole").hidden = !chosen;
  if (!chosen) drawOverview();
  else if (chosen.kind === "head") drawHead(chosen);
  else if (chosen.kind === "detector") drawDetector(chosen);
  else drawNextWord(chosen);
  document.querySelectorAll("#tour-stops button").forEach((stop, i) => {
    const unit = TOUR[i]();
    stop.setAttribute("aria-pressed", String(!!unit && isSame(unit, chosen)));
  });
}

/** The start of the calculation: a word and its position. */
function drawInput(): void {
  document.querySelector("#tour-stops button")!.setAttribute("aria-pressed", "true");
  show(`The input: “${wordAt(at)}” at position ${at + 1}`,
    make("p", "", `The calculation starts at the bottom. The model looks up 64 numbers for the token “${wordAt(at)}” and 64 numbers for position ${at + 1}, `
      + "and adds them up. The sum is the first row. From there, follow the lines upward."),
    numberRow("Which word", rowOf(activity.meaning, at), FULL), numberRow("Its position", rowOf(activity.position, at), FULL),
    numberRow("Together: the first row", rowOf(activity.rows[0], at), FULL));
}

/** Highlights each word of the story by an amount from 0 to 1. */
function highlight(kind: Unit["kind"] | "", title: string, note: string, amounts: number[], label: (i: number) => string): void {
  find("story").dataset.kind = kind;
  find("story-title").textContent = title;
  find("narration").textContent = kind ? `${note} Click another word to go there.` : note;
  document.querySelectorAll<HTMLElement>("#story .word").forEach((word, i) => {
    word.style.setProperty("--ink-amount", String(inkFor(amounts[i])));
    word.dataset.share = label(i);
    word.classList.toggle("much", amounts[i] >= 0.05);
    word.classList.toggle("later", i > at && kind === "head");
    word.setAttribute("aria-pressed", String(i === at));
  });
}

function drawOverview(): void {
  const note = `You see the path of “${wordAt(at)}”. Every word has a path of its own, through the same network.`;
  highlight("", "Click a word to light up its path", note, activity.words.map(() => 0), () => "");
  const count = (grids: Grid[]) => grids.reduce((total, { values }) => total + values.length, 0);
  const { heads, detectors, layers } = model.shape;
  const rows: [string, number][] = [
    [`A row for each of ${WORDS.length} tokens`, count([model.meanings])],
    [`A row for each of ${model.positions.rows} positions`, count([model.positions])],
    [`${layers * heads} heads`, count(model.layers.flatMap(({ heads, combine }) => [...heads.flatMap((head) => head.grids), combine]))],
    [`${layers * detectors} detectors`, count(model.layers.flatMap((layer) => [layer.detect, layer.eagerness, layer.respond]))],
    ["The scores for the next word", count([model.toScores])],
    ["Together", count(model.grids)],
  ];
  const table = make("table", "counts", make("tbody", "", ...rows.map(([name, weights]) => {
    const heading = make("th", "", name);
    heading.scope = "row";
    return make("tr", "", heading, make("td", "", weights.toLocaleString("en-US")));
  })));
  show("Click any part to look inside", make("p", "", "Pick an attention head, a detector, or a word at the top. You’ll see all of its "
    + "connections, and the weights behind them."),
    make("p", "", make("strong", "", "Learned weights: "), "fixed after training — the numbers that practice adjusted. "
      + "They stay the same for every story."),
    make("p", "", make("strong", "", "Current story: "), "the colored rows and lines change with the text you typed."),
    table);
}

function drawHead({ layer, index }: Unit): void {
  const { heads, combine } = model.layers[layer];
  const all = rowOf(activity.layers[layer].attention[index], at);
  const [most] = mostSeen(all, 1);
  const fade = model.shape.fades[index % model.shape.fades.length];
  const note = `Yellow = attention: how much this head draws on each position from “${wordAt(at)}”. Gray words come later and aren’t used.`;
  highlight("head", `Attention from “${wordAt(at)}” in layer ${layer + 1}, head ${index + 1}`, note, [...all], (i) => (i <= at ? percent(all[i]) : ""));
  const parts: [string, Grid, "rows" | "columns"][] = [
    ["What it looks for (query)", heads[index].toQuery, "rows"],
    ["What a word offers (key)", heads[index].toKey, "rows"],
    ["What it takes from that word (value)", heads[index].toValue, "rows"],
    ["What it adds to the row", blockOf(model, combine, index), "columns"],
  ];
  const total = parts.reduce((sum, [, { values }]) => sum + values.length, 0);
  const distance = fade === 0
    ? "This attention head has no extra penalty for distance."
    : "This attention head starts with a built-in preference for nearby earlier words.";
  show(`Layer ${layer + 1}, attention head ${index + 1}`,
    make("p", "", `It matches this position’s numbers most strongly with ${most === at ? "the word itself" : `“${wordAt(most)}”`} (${percent(all[most])}), and blends what it finds into the row. ${distance} Training decides what information it gathers.`),
    ...showConnection({ kind: "head", layer, index }, all),
    make("h3", "", `Its ${total.toLocaleString("en-US")} learned weights`),
    ...parts.map(([title, grid, across]) => weightMap(title, grid, across)),
    make("p", "hint", "Learned weights: fixed after training. Each column belongs to one of the 64 numbers, in the same order as in the network."));
}

/** One of the connections between two words, which the drawing leaves out: from another word's row, through a head, to this one. */
function showConnection(unit: Unit, all: Float64Array): HTMLElement[] {
  const other = mostSeen(all, 2).find((i) => i !== at && i <= at);
  if (other === undefined) return []; // The first word has nothing to look back at.
  const { rows } = activity;
  const before = unit.layer * 2;
  const connection = make("details", "", make("summary", "", `See how “${wordAt(other)}” passes something along to “${wordAt(at)}”`),
    make("p", "", `Every word has its own path through the network, and heads connect these paths. This head turns the row of “${wordAt(other)}” into numbers that `
      + `can be useful elsewhere. It multiplies them by its attention, ${percent(all[other])}, and adds the result to the row of “${wordAt(at)}”.`),
    numberRow(`1. The row of “${wordAt(other)}” before layer ${unit.layer + 1}`, rowOf(rows[before], other), FULL),
    numberRow(`2. What it passes along through this head (stronger colors than in the network)`, rowOf(passedAlong(activity, at, unit), other)),
    numberRow(`3. The row of “${wordAt(at)}” after all 8 heads have added something`, rowOf(rows[before + 1], at), FULL));
  connection.open = isConnectionOpen;
  connection.addEventListener("toggle", () => (isConnectionOpen = connection.open));
  return [connection];
}

function drawDetector(unit: Unit): void {
  const { layer, index } = unit;
  const { detect, eagerness, respond } = model.layers[layer];
  const firing = activity.words.map((_, i) => rowOf(activity.layers[layer].firing, i)[index]);
  const strongest = Math.max(...firing);
  const note = strongest > 0 ? "Green = the words where this detector fires. The numbers say how strongly."
    : "This detector stays silent for the whole story.";
  highlight("detector", `Where layer ${layer + 1}, detector ${index + 1} is active`, note, firing.map((strength) => strength / (strongest || 1)), (i) => (firing[i] > 0 ? firing[i].toFixed(1) : ""));
  const sum = flowInto(activity, at, unit).reduce((total, amount) => total + amount);
  const start = eagerness.values[index];
  const total = `The 64 numbers times their weights add up to ${signed(sum)}. Its starting point `
    + `${start < 0 ? "takes away" : "adds"} ${Math.abs(start).toFixed(2)}, which makes ${signed(sum + start)}.`;
  show(`Layer ${layer + 1}, detector ${index + 1}`,
    make("p", "", total, firing[at] > 0 ? " That is above 0, so it fires." : " That is not above 0, so it stays silent and adds nothing."),
    make("h3", "", `Its ${detect.rows + 1 + respond.columns} weights`),
    weightBars("What it listens to", columnOf(detect, index)),
    weightBars("What it adds to the row when it fires", rowOf(respond, index)),
    make("p", "hint", "Learned weights: fixed after training. Each bar belongs to one of the 64 numbers, in the same order as in the network. The last weight is the "
      + "starting point."));
}

function drawNextWord({ index }: Unit): void {
  const word = `“${labelOf(WORDS[index])}”`;
  const chances = activity.words.map((_, i) => rowOf(activity.peeks.at(-1)!, i)[index]);
  const scores = rowOf(activity.scores, at);
  const rank = scores.filter((score) => score > scores[index]).length + 1;
  const note = `Blue = the chance that ${word} comes right after each word.`;
  highlight("word", `Chance that ${word} comes after each word`, note, chances, (i) => percent(chances[i]));
  show(`Next word: ${word}`,
    make("p", "", `The 64 numbers times their weights add up to a score of ${signed(scores[index])}. That is number ${rank} of `
      + `${scores.length}, and gives it a chance of ${percent(chances[at])}.`),
    make("h3", "", `Its ${model.toScores.rows} learned weights`),
    weightBars("What raises this word’s score, and what lowers it", columnOf(model.toScores, index)),
    make("p", "hint", "Learned weights: fixed after training. Each bar belongs to one of the 64 numbers, in the same order as in the network."));
}

function show(title: string, ...contents: Node[]): void {
  find("detail-title").textContent = title;
  find("detail").replaceChildren(...contents);
}

function columnOf(grid: Grid, column: number): Float64Array {
  return Float64Array.from({ length: grid.rows }, (_, row) => rowOf(grid, row)[column]);
}

function wordAt(position: number): string {
  return labelOf(WORDS[activity.words[position]]);
}

/** What a part of the picture is, for the note next to the mouse. */
function nameAt(event: MouseEvent): string | undefined {
  const target = diagram?.find(event);
  if (!target) return undefined;
  const { row, unit, index } = target;
  if (row !== undefined) {
    const value = rowOf(activity.rows[row], at)[index];
    const change = row === 0 ? "" : ` (${signed(rowOf(activity.rows[row - 1], at)[index])} before)`;
    return `Number ${index + 1}: ${signed(value)}${change}`;
  }
  if (unit!.kind === "word") return `“${labelOf(WORDS[index])}”: ${percent(rowOf(activity.peeks.at(-1)!, at)[index])}`;
  if (unit!.kind === "head") return `Layer ${unit!.layer + 1}, attention head ${index + 1}`;
  const strength = rowOf(activity.layers[unit!.layer].firing, at)[index];
  return `Detector ${index + 1}: ${strength > 0 ? `fires, ${strength.toFixed(2)}` : "silent"}`;
}

const isSame = (a: Unit, b?: Unit) => a.kind === b?.kind && a.layer === b.layer && a.index === b.index;
drawing.addEventListener("click", (event) => {
  const unit = diagram?.find(event)?.unit;
  if (unit) choose(isSame(unit, chosen) ? undefined : unit);
});
drawing.addEventListener("keydown", (event) => {
  const moves: Record<string, [across: number, up: number]> = {
    ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1],
  };
  if (event.key === "Escape") return choose();
  if (!(event.key in moves) || event.metaKey || event.ctrlKey || event.altKey) return;
  event.preventDefault();
  choose(chosen ? diagram!.step(chosen, ...moves[event.key]) : { kind: "head", layer: 0, index: 0 });
});
find("whole").addEventListener("click", () => choose());
document.querySelectorAll("#tour-stops button").forEach((stop, i) => stop.addEventListener("click", () => goTo(i)));
explainOnHover(drawing, nameAt);
buildAsker(read, false);
