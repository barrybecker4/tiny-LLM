// See the network: draws the whole model, and lights it up with your story.

import type { Grid } from "../model/grid.ts";
import { WORDS } from "../model/words.ts";
import { blockOf, linesInto, passedAlong, rowOf, watch, type Activity, type Unit } from "./activity.ts";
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
  const guessAt = (layer: number) => labelOf(best(rowOf(activity.peeks[layer], at), 1)[0].word);
  const [early, late] = [guessAt(1), guessAt(layers)];
  const steps = make("ol", "path",
    make("li", "", `“${wordAt(at)}” and its position become a row of 64 numbers.`),
    make("li", "", `In each of the ${layers} layers, 8 attention heads compare this word with itself and the earlier words, and add information from the best matches. `
      + "Then 64 detectors update the row on its own. Every layer has its own fixed weights."),
    make("li", "", "At the top, a last set of fixed weights gives every possible next token a score. The scores become chances."));
  show(`The path of “${wordAt(at)}” in short`, steps,
    make("p", "", early === late ? `Here, the best guess is “${late}” after layer 1, and still is at the end.`
      : `Here, the best guess is “${early}” after layer 1, and “${late}” at the end.`),
    make("p", "", make("strong", "", "Click any head, detector or next word"), " to see what it does. Not every detector fires. The active ones are green."),
    moreDetails("counts", "More details: how many weights there are", make("p", "", make("strong", "", "Learned weights"), " are the numbers that practice "
      + "adjusted. They stay the same for every story. The colored rows and lines belong to the ", make("strong", "", "current story"), "."), table));
}

/** The details that someone has opened. They stay open for the next part, too. */
const opened = new Set<string>();

/** Something that not everyone wants to see. Details with the same name open and close together. */
function moreDetails(name: string, summary: string, ...contents: Node[]): HTMLDetailsElement {
  const details = make("details", "", make("summary", "", summary), ...contents);
  details.open = opened.has(name);
  details.addEventListener("toggle", () => (details.open ? opened.add(name) : opened.delete(name)));
  return details;
}

/** The same calculation with only a few easy numbers. */
function toyExample(...lines: string[]): HTMLElement {
  return make("div", "example", make("strong", "", "Simplified example"), ...lines.map((line) => make("p", "", line)));
}

function drawHead({ layer, index }: Unit): void {
  const { heads, combine } = model.layers[layer];
  const all = rowOf(activity.layers[layer].attention[index], at);
  const [most] = mostSeen(all, 1);
  const fade = model.shape.fades[index % model.shape.fades.length];
  const note = `Yellow = attention: how much this head draws on each position from “${wordAt(at)}”. Gray words come later and aren’t used.`;
  highlight("head", `Attention from “${wordAt(at)}” in layer ${layer + 1}, head ${index + 1}`, note, [...all], (i) => (i <= at ? percent(all[i]) : ""));
  const parts: [string, Grid, "rows" | "columns"][] = [
    ["Query: what this position looks for", heads[index].toQuery, "rows"],
    ["Key: what a position offers", heads[index].toKey, "rows"],
    ["Value: the information that is passed along", heads[index].toValue, "rows"],
    ["From the blended values to the 64 numbers of the row", blockOf(model, combine, index), "columns"],
  ];
  const total = parts.reduce((sum, [, { values }]) => sum + values.length, 0);
  const distance = fade === 0
    ? "This attention head has no extra penalty for distance."
    : "This attention head starts with a built-in preference for nearby earlier words.";
  show(`Layer ${layer + 1}, attention head ${index + 1}`,
    make("p", "", make("strong", "", `For “${wordAt(at)}”, this head draws most on ${most === at ? "the word itself" : `“${wordAt(most)}”`} (${percent(all[most])}).`)),
    make("p", "", "The query and key lists determine how much attention one position gives another. The value list is the information passed along. "
      + `Training adjusts how all three are calculated. ${distance}`),
    toyExample("The query of “?” is [1, 0, 2]. The key of “garden” is [1, 1, 1], so their match is 1×1 + 0×1 + 2×1 = 3. The key of “the” is [0, 1, 0], so its match is 0.",
      "As shares of 100%, that is 95% for “garden” and 5% for “the”.",
      "The values are [2, 0, 1] and [0, 4, 0]. 95% of the first plus 5% of the second gives [1.9, 0.2, 0.95]."),
    ...showConnection({ kind: "head", layer, index }, all),
    moreDetails("weights", `Show all ${total.toLocaleString("en-US")} weights`,
      make("p", "", "Each column belongs to one of the 64 numbers in a row, in the same order as in the network. In the first three grids, each line of "
        + "squares makes one of the 8 numbers in that list. In the last one, each line spreads one of the 8 blended numbers over the row."),
      ...parts.map(([title, grid, across]) => weightMap(title, grid, across))));
}

/** One of the connections between two words, which the drawing leaves out: from another word's row, through a head, to this one. */
function showConnection(unit: Unit, all: Float64Array): HTMLElement[] {
  const other = mostSeen(all, 2).find((i) => i !== at && i <= at);
  if (other === undefined) return []; // The first word has nothing to look back at.
  const { rows } = activity;
  const before = unit.layer * 2;
  return [moreDetails("connection", `See how “${wordAt(other)}” passes something along to “${wordAt(at)}”`,
    make("p", "", `Every word has its own path through the network, and heads connect these paths. This head turns the row of “${wordAt(other)}” into numbers that `
      + `can be useful elsewhere. It multiplies them by its attention, ${percent(all[other])}, and adds the result to the row of “${wordAt(at)}”.`),
    numberRow(`1. The row of “${wordAt(other)}” before layer ${unit.layer + 1}`, rowOf(rows[before], other), FULL),
    numberRow(`2. What it passes along through this head (stronger colors than in the network)`, rowOf(passedAlong(activity, at, unit), other)),
    numberRow(`3. The row of “${wordAt(at)}” after all 8 heads have added something`, rowOf(rows[before + 1], at), FULL))];
}

function drawDetector(unit: Unit): void {
  const { layer, index } = unit;
  const { detect, eagerness, respond } = model.layers[layer];
  const firing = activity.words.map((_, i) => rowOf(activity.layers[layer].firing, i)[index]);
  const strongest = Math.max(...firing);
  const note = strongest > 0 ? "Green = the words where this detector fires. The numbers say how strongly."
    : "This detector stays silent for the whole story.";
  highlight("detector", `Where layer ${layer + 1}, detector ${index + 1} is active`, note, firing.map((strength) => strength / (strongest || 1)), (i) => (firing[i] > 0 ? firing[i].toFixed(1) : ""));
  const fires = firing[at] > 0;
  show(`Layer ${layer + 1}, detector ${index + 1}`,
    make("p", "", make("strong", "", fires ? `At “${wordAt(at)}”, this detector fires with a strength of ${firing[at].toFixed(2)}.` : `At “${wordAt(at)}”, this detector is silent.`),
      strongest > 0 || fires ? "" : " It is silent for the whole story. Usually, only about a third of the detectors fire at a word."),
    make("p", "", "It multiplies each of the 64 inputs by its learned weight and adds the results, plus one extra learned number. If the total is above 0, the "
      + "detector passes that total on. Otherwise it contributes 0."),
    ...drawSum(unit, eagerness.values[index], fires),
    toyExample("The inputs are [2, −1, 0.5] and the weights [1, 0.5, −2]. That makes 2×1 + (−1)×0.5 + 0.5×(−2) = 0.5. Each of these three products would be one line.",
      "A bias of 0.3 raises it to 0.8. That is above 0, so the detector passes on 0.8."),
    moreDetails("weights", `Show all ${detect.rows + 1 + respond.columns} weights`,
      make("p", "", "Each bar belongs to one of the 64 numbers in a row, in the same order as in the network. The last weight is the bias."),
      weightBars("What it listens to", columnOf(detect, index)),
      weightBars("What it adds to the row when it fires", rowOf(respond, index))));
}

/** Shows how the lines into a detector add up: each is a number from the story, times a fixed weight. */
function drawSum(unit: Unit, bias: number, fires: boolean): Node[] {
  const lines = linesInto(activity, at, unit);
  const strongest = lines.slice(0, 3);
  const total = lines.reduce((sum, { amount }) => sum + amount, bias);
  // We round every line, and let the others make up the difference, so that the numbers on the page add up.
  const rounded = (value: number) => Number(value.toFixed(2));
  const others = strongest.reduce((rest, { amount }) => rest - rounded(amount), rounded(total) - rounded(bias));
  const row = (name: string, ...cells: string[]) => {
    const heading = make("th", "", name);
    heading.scope = "row";
    return make("tr", "", heading, ...cells.map((cell) => make("td", "", cell)));
  };
  const head = make("thead", "", make("tr", "", make("td"), ...["Your story", "×\u00a0Fixed weight", "=\u00a0Line"].map((name) => {
    const heading = make("th", "", name);
    heading.scope = "col";
    return heading;
  })));
  return [
    make("p", "", make("strong", "", "The strongest lines from below"), ", with rounded numbers:"),
    make("table", "counts adding", head, make("tbody", "",
      ...strongest.map(({ index, value, weight, amount }) => row(`Number ${index + 1}`, signed(value), signed(weight), signed(amount))),
      row(`The other ${lines.length - strongest.length} lines`, "", "", signed(others)),
      row("Bias, the extra number", "", "fixed", signed(bias)),
      row("Total", "", "", signed(total)))),
    make("p", "", `The total is ${fires ? "above 0, so it fires" : "not above 0, so it adds nothing"}. Click another word: the weights stay the same, but the numbers and the lines change.`),
    make("p", "hint", "Before this step, the model rescales the row to a typical size. So these numbers differ from the ones you see when you point at the row."),
  ];
}

function drawNextWord({ index }: Unit): void {
  const word = `“${labelOf(WORDS[index])}”`;
  const chances = activity.words.map((_, i) => rowOf(activity.peeks.at(-1)!, i)[index]);
  const scores = rowOf(activity.scores, at);
  const rank = scores.filter((score) => score > scores[index]).length + 1;
  const note = `Blue = the chance that ${word} comes right after each word.`;
  highlight("word", `Chance that ${word} comes after each word`, note, chances, (i) => percent(chances[i]));
  show(`Next word: ${word}`,
    make("p", "", make("strong", "", `After “${wordAt(at)}”, ${word} gets a chance of ${percent(chances[at])}. It ranks ${ordinal(rank)} out of ${scores.length}.`)),
    make("p", "", "The final row gives every possible next token a score: each of the 64 numbers times its learned weight, added up. The model converts all "
      + `scores into chances that add up to 100%. Higher scores get larger chances. Here, the score of ${word} is ${signed(scores[index])}.`),
    toyExample("If “garden” has a score of 2, “kitchen” 1 and “park” 0, their chances are 67%, 24% and 9%."),
    moreDetails("weights", `Show all ${model.toScores.rows} weights`,
      make("p", "", "Each bar belongs to one of the 64 numbers in a row, in the same order as in the network."),
      weightBars("What raises this word’s score, and what lowers it", columnOf(model.toScores, index))));
}

/** 1st, 2nd, 3rd, and so on. */
function ordinal(rank: number): string {
  const ending = Math.floor(rank / 10) % 10 === 1 ? "th" : ["th", "st", "nd", "rd"][rank % 10] ?? "th";
  return `${rank}${ending}`;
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
