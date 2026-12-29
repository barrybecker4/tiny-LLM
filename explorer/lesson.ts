// The guided lesson: takes students from words to an answer, one step at a time. What it says is in lesson.html.
// This file runs the pictures, with the same real model as the other pages, and the questions.

import { record } from "../model/recorder.ts";
import { QUESTION_KINDS } from "../model/stories.ts";
import type { Transformer } from "../model/transformer.ts";
import { decode, encode, WORDS } from "../model/words.ts";
import { answer, chancesAfter } from "../model/writer.ts";
import { rowOf, watch } from "./activity.ts";
import { paint, shape } from "./diagram.ts";
import { COLLECTOR, NOTABLE, type Findings } from "./findings.ts";
import { guessBars, guessCard, guessKey } from "./guesses.ts";
import { carriersAt, chancesAfterPutBack, swapWord, type Swap } from "./news.ts";
import { freshNotes, openNotes, saveNotes, writeUp } from "./notes.ts";
import { button, find, labelOf, make, percent } from "./page.ts";
import { nameOf, switchOff, type HeadPart } from "./parts.ts";
import { RULES_ORIGIN, rulesList } from "./rules.ts";
import { buildStages, drawStages } from "./stages.ts";
import { buildStory, drawStory, sentencesOf } from "./story.ts";
import { best, inkFor, mostSeen, sharesOfHead, type Thought } from "./thought.ts";
import { fetchFindings, fetchMilestones, fetchModel, orExplain } from "./trained.ts";
import { stopWriting, writeInto } from "./writing.ts";

const STORY = "Ann took the ball to the kitchen. Ann gave the ball to Bill. Bill went to the garden.";
const QUESTION = "Where is the ball?";
/** The copies of the model that the lesson shows, by how many stories they had practiced on. */
const MOMENTS = [0, 2000, 5000, 40_000, 300_000];
/** The two “Ann”s in the lesson story: first word, and the start of sentence 2. */
const ANN_PAIR: [number, number] = [0, 8];

const steps = [...document.querySelectorAll<HTMLElement>(".step")];
const names = new Map(steps.map((step) => [step.id, step.dataset.name!]));
const words = encode(`${STORY} ${QUESTION}`);
const [ANN, BILL, GARDEN] = ["Ann", "Bill", "garden"].map((word) => encode(word)[0]);
const garden = words.indexOf(GARDEN);
const mark = words.length - 1;
const model = await orExplain(fetchModel());
const recording = record(model, words);
const activity = watch(model, words);
let notes = openNotes(steps[0].id);
/** Which two story positions the numbers step is comparing. */
let comparedPair: [number, number] = [...ANN_PAIR];

/** What the picture of each step shows when a student gets there. `found` is whether they have seen the right answer. */
const PICTURES: Record<string, (found: boolean) => void> = {
  "you-first": () => plainStory(words),
  "numbers": () => compareWords(comparedPair),
  "next-word": () => guessAfter(positionOf(pressedAnswer("next-word")?.dataset.after ?? "Ann")),
  "practice": () => startPractice(),
  "look-back": (found) => (found ? lookBack(NOTABLE.whoWentWhere, garden) : plainStory(words, false)),
  "layers": () => showLayer(1),
  "change": (found) => followNews(found),
  "surgery": () => testHeads(NOTABLE.onlyLooks),
};
/** These pictures change with the right answer. Those of two steps would even give it away, so they only show everything once it is found. */
const REDRAWN = ["next-word", "look-back", "change"];

/** Puts the story on the page without any highlights. */
function plainStory(numbers: number[], withQuestion = true, choose: (i: number) => void = () => {}): HTMLButtonElement[] {
  buildStory(numbers, choose);
  find("next").hidden = true;
  const buttons = [...document.querySelectorAll<HTMLButtonElement>("#story .word")];
  if (choose.length === 0) for (const word of buttons) word.disabled = true; // There is nothing to click.
  tellClicks(choose.length > 0);
  if (!withQuestion) buttons.at(-1)!.parentElement!.hidden = true; // The words of the story can't see the question yet.
  return buttons;
}

/** Says above the story what a click on a word does, if it does anything. */
function tellClicks(clickable: boolean): void {
  const hint = find("story-hint");
  hint.hidden = !clickable;
  hint.textContent = hint.parentElement!.dataset.clicks ?? "";
}

/** Shows how the rows of two words start out. Clicking another word replaces the older of the two. */
function compareWords(pair: [number, number]): void {
  comparedPair = pair;
  const buttons = plainStory(words, true, (i) => { if (!pair.includes(i)) compareWords([pair[1], i]); });
  buttons.forEach((word, i) => word.setAttribute("aria-pressed", String(pair.includes(i))));
  find("compared").replaceChildren(...[...pair].sort((a, b) => a - b).map((i) => {
    const word = rowOf(activity.meaning, i);
    const position = rowOf(activity.position, i);
    const sum = rowOf(activity.rows[0], i);
    return make("div", "sum",
      make("h3", "", `“${WORDS[words[i]]}” at position ${i + 1}`),
      numberRow(`The word “${WORDS[words[i]]}”`, word),
      numberRow(`+ position ${i + 1}`, position),
      numberRow("= all it has so far", sum),
      make("p", "sample", `First four numbers: ${sample(word)} + ${sample(position)} = ${sample(sum)}`),
    );
  }));
  showNeighbors();
}

/** Nearest word rows, measured on this trained model, to show that similar uses cluster. */
function showNeighbors(): void {
  const near = (word: string) => nearestWords(word, 5).map(({ word: other }) => `“${other}”`).join(", ");
  find("neighbors").replaceChildren(
    make("p", "", make("strong", "", "Nearest rows to “kitchen”: "), near("kitchen"), ". Those are other places."),
    make("p", "", make("strong", "", "Nearest rows to “Ann”: "), near("Ann"), ". Those are other people."),
  );
}

function nearestWords(word: string, count: number): { word: string; distance: number }[] {
  const index = WORDS.indexOf(word);
  const base = rowOf(model.meanings, index);
  return WORDS.map((other, i) => {
    const row = rowOf(model.meanings, i);
    let total = 0;
    for (let j = 0; j < base.length; j++) {
      const delta = base[j] - row[j];
      total += delta * delta;
    }
    return { word: other, distance: Math.sqrt(total) };
  }).filter((each) => each.word !== word && !each.word.startsWith("<"))
    .sort((a, b) => a.distance - b.distance).slice(0, count);
}

function sample(values: Float64Array, count = 4): string {
  return `[${[...values].slice(0, count).map((value) => value.toFixed(2)).join(", ")}, …]`;
}

/** A row of numbers as colored cells. Hover, focus, or tap a cell to read its value. */
function numberRow(label: string, values: Float64Array): HTMLElement {
  const readout = make("span", "cell-value", "Hover a cell");
  const cells = [...values].map((value, i) => {
    const cell = shape("rect", {
      x: i * 10, y: 0, width: 9, height: 16, rx: 1.5, class: "cell", tabindex: "0", role: "img",
      "aria-label": `Number ${i + 1}: ${value.toFixed(2)}`,
    });
    paint(cell, value, 3);
    const show = () => { readout.textContent = `#${i + 1}: ${value.toFixed(2)}`; };
    cell.addEventListener("pointerenter", show);
    cell.addEventListener("focus", show);
    cell.addEventListener("click", show);
    return cell;
  });
  return make("div", "number-row", make("span", "", label), shape("svg", { viewBox: "0 0 640 16" }, ...cells), readout);
}

/** Reuses the colored rows so students can see garden’s numbers change after layers. */
function showGardenRows(layer: number): void {
  const after = layer * 2;
  find("garden-rows").replaceChildren(
    make("p", "", "This started as just the word and its position. Each layer adds information gathered from the story."),
    numberRow("“garden” at the start", rowOf(activity.rows[0], garden)),
    numberRow(`“garden” after layer ${layer}`, rowOf(activity.rows[after], garden)),
  );
}

/** Follows the “?” row as layers update it toward next-word chances. */
function showMarkRows(layer: number): void {
  const parts: HTMLElement[] = [
    make("p", "", "The model’s answer comes from this row at “?”. Each layer keeps earlier information and adds to it."),
  ];
  if (layer >= 3) {
    parts.push(
      numberRow("“?” before layer 3", rowOf(activity.rows[4], mark)),
      numberRow("“?” after layer 3", rowOf(activity.rows[6], mark)),
    );
    if (layer >= 4) parts.push(numberRow("“?” after layer 4", rowOf(activity.rows[8], mark)));
  } else {
    parts.push(numberRow("“?” at the start", rowOf(activity.rows[0], mark)));
    if (layer > 0) parts.push(numberRow(`“?” after layer ${layer}`, rowOf(activity.rows[layer * 2], mark)));
  }
  find("mark-rows").replaceChildren(...parts);
}

/** Shows the guess after a word, and highlights everything that the model uses for it: the story from the beginning up to that word. */
function guessAfter(at: number): void {
  const buttons = plainStory(words, true, (i) => guessAfter(i));
  buttons.forEach((word, i) => {
    word.setAttribute("aria-pressed", String(i === at));
    word.classList.toggle("used", i <= at);
    word.classList.toggle("later", i > at);
  });
  const chances = rowOf(recording.guesses.at(-1)!, at);
  const [start] = sentencesOf(words).findLast(([first]) => first <= at)!;
  find("after-word").textContent = `What comes after “${start > 0 ? "… " : ""}${decode(words.slice(start, at + 1))}”?`;
  const guesses = best(chances, 5);
  const following = at === mark ? guesses[0].word : WORDS[words[at + 1]];
  find("next-words").replaceChildren(...guessBars(guesses, following),
    guessKey(guesses.length, at === mark ? "the model’s answer" : `“${following}”, the next word in this story`));
  find("answer-explained").hidden = at !== mark;
  for (const option of document.querySelectorAll<HTMLElement>("#same-words [data-after]")) {
    option.setAttribute("aria-pressed", String(positionOf(option.dataset.after!) === at));
  }
}

/** Where a phrase ends when the story first uses it. */
function positionOf(phrase: string): number {
  const sought = encode(phrase);
  return words.findIndex((_, i) => sought.every((word, j) => words[i + j] === word)) + sought.length - 1;
}

/** The answer whose response a student sees in a step. */
function pressedAnswer(id: string): HTMLElement | undefined {
  return document.querySelector<HTMLElement>(`#${id} .quiz [aria-pressed="true"]`) ?? undefined;
}

/** Goes back to one of the saved copies of the model. */
async function showMoment(i: number): Promise<void> {
  const stories = MOMENTS[i].toLocaleString("en-US");
  slider.value = String(i);
  slider.setAttribute("aria-valuetext", `${stories} stories`);
  [...find("moments").children].forEach((stop, j) => stop.setAttribute("aria-pressed", String(i === j)));
  find("moment-name").textContent = i === 0 ? "Before any practice" : `After practicing on ${stories} stories`;

  // Nothing from the previous moment may stay on the page while this one loads.
  if (!opened.has(MOMENTS[i])) {
    stopWriting(find("young-story"));
    find("young-answers").replaceChildren();
    find("moment-status").textContent = "Loading this stage…";
  }
  const young = await openCopy(MOMENTS[i]).catch(() => undefined);
  if (Number(slider.value) !== i) return; // They have moved on.
  find("moment-status").textContent = young ? "" : "This stage could not be loaded. Click its number to try again.";
  if (!young) return;
  writeInto(find("young-story"), young, 3);
  const questions = [["Where is Bill?", "garden"], ["Who has the ball?", "Bill"], ["Where is the ball?", "garden"]];
  find("young-answers").replaceChildren(make("tbody", "", ...questions.map(([question, right]) => {
    const said = answer(young, STORY, question);
    const heading = make("th", "", question);
    heading.scope = "row";
    return make("tr", "", heading, make("td", said === right ? "right" : "wrong", said === right ? `${said} ✓` : `${said} ✗ (correct: ${right})`));
  })));
  if (i === MOMENTS.length - 1) settle("practice");
}

/** Short role labels for the two heads the lesson examines. These descriptions don’t fit every word. */
const HEAD_ROLES: { part: HeadPart; role: string }[] = [
  { part: NOTABLE.whoWentWhere, role: "Layer 1, head 2: who went here?" },
  { part: COLLECTOR, role: "Layer 2, head 8: who received the ball?" },
];

/** Shows where one head looks from a word. */
function lookBack(part: HeadPart, from: number): void {
  const thought: Thought = { words, recording, from, layer: part.layer + 1, head: part.head };
  buildStory(words, (i) => lookBack(part, i));
  tellClicks(true);
  drawStory(thought);
  find("which-head").replaceChildren(...HEAD_ROLES.map(({ part: each, role }) =>
    choice(role, each === part, () => lookBack(each, from))));
  const shares = sharesOfHead(thought, part.head);
  const [most] = mostSeen(shares, 1);
  find("looks-at").textContent = `This picture shows which positions received attention. “${WORDS[words[from]]}” matches `
    + `${most === from ? "itself" : nameWord(words, most)} most strongly: ${percent(shares[most])}. `
    + "The experiments in the next steps test what information those positions carry.";
  showGardenRows(part.layer + 1);
  guide(part.layer + 1, WORDS[words[from]]);
}

/** How many actions of the tour through the two heads the student has done. */
let toured = 0;

/** Shows the explanation of every action that the student has done, and then only the next action. */
function guide(layer: number, word: string): void {
  const actions = [...find("tour").children] as HTMLElement[];
  const isDone = ({ dataset }: HTMLElement) => Number(dataset.layer) === layer && (dataset.word ?? word) === word;
  while (toured < actions.length && isDone(actions[toured])) toured++;
  actions.forEach((action, i) => {
    action.hidden = i > toured;
    action.querySelector("p")!.hidden = i >= toured;
  });
}

function showLayer(layer: number): void {
  const thought: Thought = { words, recording, from: words.length - 1, layer };
  plainStory(words);
  drawStory(thought);
  drawStages(thought);
  find("avg-attention").hidden = layer === 0;
  showMarkRows(layer);
}

/** Sends Ann to the garden instead of Bill, and traces which word’s row carries that effect after each layer. */
function followNews(found: boolean): void {
  const at = words.lastIndexOf(BILL);
  const swap = swapWord(model, words, at, ANN);
  if (!found) {
    showChangedStory(swap, at, 1);
    return;
  }
  const stages = swap.stages.after.map((_, stage) => carriersAt(swap, stage));
  const gardenAt = swap.words.after.indexOf(GARDEN);
  find("versions").replaceChildren(
    choice("Original: Bill went to the garden", false, () => showOriginalStory(swap)),
    choice("Changed: Ann went to the garden", true, () => showChangedStory(swap, at, 1, stages)),
  );
  find("swap-answers").replaceChildren(
    guessCard("Original story", best(chancesAfter(model, words), 2)),
    guessCard("Changed story", best(chancesAfter(model, swap.words.after), 2)),
    guessKey(2),
  );
  find("trace-layers").replaceChildren(...stages.map((_, stage) =>
    choice(stage === 0 ? "Before layer 1" : `After layer ${stage}`, stage === 1,
      () => showChangedStory(swap, at, stage, stages))));
  find("put-back").replaceChildren(
    make("h3", "", "Three runs of the put-back test"),
    make("p", "", "After layer 1, we copy garden’s original 64 numbers into the changed story, then finish."),
    make("div", "put-back-runs",
      guessCard("1. Original story", best(chancesAfter(model, words), 2)),
      guessCard("2. Changed story", best(chancesAfter(model, swap.words.after), 2)),
      guessCard("3. Changed, with garden’s original numbers after layer 1", best(chancesAfterPutBack(swap, 1, gardenAt), 2)),
      guessKey(2)),
  );
  showChangedStory(swap, at, 1, stages);
}

function showOriginalStory(swap: Swap): void {
  plainStory(words);
  find("next").hidden = false;
  find("next").textContent = WORDS[swap.answers.before];
  find("trace-layers").hidden = true;
  find("trace-note").hidden = true;
  find("trace-key").hidden = true;
  for (const button of find("versions").querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.textContent?.startsWith("Original")));
  }
}

function showChangedStory(swap: Swap, at: number, stage: number, stages?: Float64Array[]): void {
  const buttons = plainStory(swap.words.after);
  buttons[at].classList.add("changed");
  buttons[at].setAttribute("aria-pressed", "true");
  find("next").hidden = false;
  find("next").textContent = WORDS[swap.answers.after];
  find("trace-layers").hidden = !stages;
  find("trace-note").hidden = !stages;
  find("trace-key").hidden = !stages;
  if (find("versions").childElementCount > 0) {
    for (const button of find("versions").querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.textContent?.startsWith("Changed")));
    }
  }
  if (!stages) return;
  const carried = stages[stage];
  buttons.forEach((word, i) => {
    word.style.setProperty("--ink-amount", String(inkFor(carried[i])));
    word.dataset.share = percent(carried[i]);
    word.classList.toggle("much", carried[i] >= 0.05);
    word.classList.toggle("changed", i === at);
  });
  find("trace-note").textContent = describeCarriers(swap.words.after, carried, at);
  for (const [i, button] of find("trace-layers").querySelectorAll("button").entries()) {
    button.setAttribute("aria-pressed", String(i === stage));
  }
}

/** Says which positions restore the original answer when we put their original numbers back. */
function describeCarriers(numbers: number[], amounts: Float64Array, changedAt: number): string {
  const carriers = mostSeen(amounts, 2).filter((i) => amounts[i] >= 0.2)
    .map((i) => `${nameWord(numbers, i)} (${percent(amounts[i])})`);
  if (carriers.length === 0) {
    if (amounts[changedAt] < 0.05) {
      return "The changed name still has its own numbers. Restoring only that position no longer changes the final answer. "
        + "The effect may be spread across several positions, so substituting just one isn’t enough.";
    }
    return "Substituting any single position had little effect here. The effect may be spread across several positions, so substituting just one isn’t enough.";
  }
  return `Restoring the original numbers at ${carriers.join(" and ")} brings the chance of the original answer back.`;
}

/** Which of the two layer-3 heads the student has switched off. */
const offHeads = new Set<number>();

/** Shows where a head looks from “?”, and lets the student switch heads off to update the answer live. */
function testHeads(view: HeadPart): void {
  const both = [NOTABLE.onlyLooks, NOTABLE.secondStep];
  plainStory(words);
  drawStory({ words, recording, from: words.length - 1, layer: view.layer + 1, head: view.head });
  find("suspects").replaceChildren(...both.map((each) =>
    choice(`Head ${each.head + 1} looks`, each === view, () => testHeads(each))));
  find("switches").replaceChildren(...both.map((each) => {
    const off = offHeads.has(each.head);
    const toggle = button(off ? `Restore head ${each.head + 1}` : `Switch off head ${each.head + 1}`, () => {
      if (off) offHeads.delete(each.head);
      else offHeads.add(each.head);
      testHeads(view);
    });
    toggle.setAttribute("aria-pressed", String(off));
    return toggle;
  }));
  const silenced = both.filter((each) => offHeads.has(each.head));
  const patient = silenced.length > 0 ? switchOff(model, silenced) : model;
  const now = best(chancesAfter(patient, words), 2);
  find("next").hidden = false;
  find("next").textContent = labelOf(now[0].word);
  const label = silenced.length === 0 ? "Nothing switched off"
    : `With ${silenced.map((each) => `head ${each.head + 1}`).join(" and ")} off`;
  const rightFor = (each?: HeadPart) =>
    findings?.surgery.parts.find(({ part }) => each && nameOf(part) === nameOf(each))?.right["where is thing"];
  const multi = silenced.length === 1 ? rightFor(silenced[0])
    : silenced.length === 0 ? findings?.surgery.whole["where is thing"] : undefined;
  find("operated").replaceChildren(
    guessCard("Every part working", best(chancesAfter(model, words), 2)),
    make("div", "", guessCard(label, now),
      make("p", "", multi === undefined ? "" : `Other stories: ${percent(multi)} right`)),
    guessKey(2),
  );
  if (silenced.length === 1 && silenced[0] === NOTABLE.onlyLooks) settle("surgery");
}

function choice(text: string, pressed: boolean, choose: () => void): HTMLButtonElement {
  const element = button(text, () => {
    const i = [...element.parentElement!.children].indexOf(element);
    const group = element.parentElement!;
    choose();
    (group.children[i] as HTMLElement).focus(); // Drawing it again would lose the keyboard's place.
  });
  element.setAttribute("aria-pressed", String(pressed));
  return element;
}

function nameWord(numbers: number[], i: number): string {
  if (i === numbers.length - 1) return "the final “?”";
  return `“${WORDS[numbers[i]]}” in sentence ${sentencesOf(numbers).findIndex((positions) => positions.includes(i)) + 1}`;
}

/** Fills in the numbers that we measured, so that the text stays true if the model is trained again. */
function fillIn({ learning, surgery, handover }: Findings): void {
  const [place, mark] = [handover.carried["the place they go to"][2], handover.carried["the question mark"][2]];
  const lookAt = ({ layer, head }: HeadPart) => percent(rowOf(recording.attention[layer][head], words.length - 1)[garden]);
  const numbers: Record<string, string> = {
    weights: model.grids.reduce((total, { values }) => total + values.length, 0).toLocaleString("en-US"),
    swaps: String(handover.swaps), atPlace: percent(place), atMark: mark < 0.005 ? "none" : percent(mark),
    looks3: lookAt(NOTABLE.onlyLooks), looks8: lookAt(NOTABLE.secondStep),
    proper: percent(learning.snapshots.find(({ practiced }) => practiced === 5000)!.proper),
    operations: String(surgery.stories / QUESTION_KINDS.length),
  };
  for (const span of document.querySelectorAll<HTMLElement>("[data-number]")) span.textContent = numbers[span.dataset.number!];
}

/** Goes to a step. The address follows, so that the browser's Back button and links to a step work. */
function show(id: string): void {
  const at = Math.max(0, steps.findIndex((step) => step.id === id));
  const step = steps[at];
  notes.step = step.id;
  if (at === steps.length - 1) notes.finished ??= Date.now();
  saveNotes(notes);
  for (const each of steps) each.hidden = each !== step;
  step.querySelector(".slot")?.append(find("story-hint"), find("story"));
  drawSteps(at);
  highlightFlow(step.dataset.stage ?? "");
  reveal(step);
  PICTURES[step.id]?.(isFound(step));
  find("back").hidden = at === 0;
  find("onward").hidden = at === steps.length - 1;
  find("onward").textContent = at === steps.length - 1 ? "" : `Next: ${steps[at + 1].dataset.name}`;
}

/** Marks where this step sits on the story → numbers → layers → chances path. Training sits beside that path. */
function highlightFlow(stage: string): void {
  for (const item of document.querySelectorAll<HTMLElement>("#flow [data-stage]")) {
    const here = item.dataset.stage === stage;
    item.toggleAttribute("aria-current", here);
    item.classList.toggle("current", here);
  }
}

function drawSteps(at: number): void {
  find("steps").replaceChildren(...steps.map((step, i) => {
    const link = make("a", "", step.dataset.name!, make("small", "", `${step.dataset.minutes} min`));
    link.href = `#${step.id}`;
    if (i === at) link.setAttribute("aria-current", "step");
    return make("li", i < at ? "done" : "", link);
  }));
}

/**
 * Shows what a step has to say. A wrong guess gets a response. Once the right answer is found, every answer has its
 * response below it, and the rest of the step appears. `chosen` is the answer that the student clicked last.
 */
function reveal(step: HTMLElement, chosen?: HTMLElement): void {
  const options = optionsOf(step);
  const predicting = isPrediction(step);
  const guess = notes.answers[step.id];
  const found = isFound(step);
  const right = options.find((option) => "right" in option.dataset);
  // Someone who comes back to a step sees the right answer if they found it, or else their first guess.
  chosen ??= found && !predicting ? right : options.find((option) => option.textContent === guess?.text);
  for (const part of step.querySelectorAll<HTMLElement>(".after")) part.hidden = !found;
  step.querySelectorAll<HTMLElement>(".why").forEach((why, i) => {
    why.hidden = !found && (predicting || options[i] !== chosen);
    why.dataset.verdict = predicting ? "" : options[i] === right ? "✓ That’s right. " : found ? "✗ " : "✗ Not quite. ";
    why.classList.toggle("wrong", options[i] !== right);
  });
  for (const option of options) {
    const isGuess = option.textContent === guess?.text;
    option.setAttribute("aria-pressed", String(option === chosen));
    option.classList.toggle("right", found && !predicting && option === right);
    option.dataset.mark = !isGuess ? "" : predicting ? "your prediction" : found ? "" : "first guess";
    option.disabled = found && predicting; // The result is in, so it's too late to predict it.
  }
  // Every quiz response on this step refers to the two “Ann”s, so put that comparison back.
  if (step.id === "numbers" && chosen && (comparedPair[0] !== ANN_PAIR[0] || comparedPair[1] !== ANN_PAIR[1])) {
    compareWords(ANN_PAIR);
  }
  const more = step.querySelector<HTMLElement>(".more");
  if (!more) return;
  more.hidden = !guess || (found && !predicting);
  more.textContent = !predicting ? "Try another answer."
    : `Your prediction: “${guess?.text}”. ` + (!found ? `Let’s check. ${step.querySelector<HTMLElement>(".quiz")!.dataset.check}`
      : guess?.text === right?.textContent ? "The result matches it." : "The result is different.");
  step.querySelector<HTMLElement>(".stuck")?.toggleAttribute("hidden", found);
}

/** The answers that a student can choose from in a step. */
function optionsOf(step: HTMLElement): HTMLButtonElement[] {
  return [...step.querySelectorAll<HTMLButtonElement>(".quiz button:not(.stuck)")];
}

/** Does this step ask for a prediction? Then an experiment gives the answer, and no choice is a mistake. */
function isPrediction(step: HTMLElement): boolean {
  return step.querySelector(".quiz.prediction") !== null;
}

/** Has the student seen the right answer in this step? A step without a question has nothing to find. */
function isFound(step: HTMLElement): boolean {
  return !step.querySelector(".quiz") || notes.answers[step.id]?.right || notes.found.includes(step.id);
}

/** Shows everything in a step: the student found the right answer, asked for it, or finished the experiment. */
function settle(id: string): void {
  if (notes.found.includes(id)) return;
  notes.found.push(id);
  saveNotes(notes);
  reveal(steps.find((step) => step.id === id)!);
  if (REDRAWN.includes(id)) PICTURES[id](true);
}

for (const step of steps) {
  const quiz = step.querySelector(".quiz");
  if (!quiz) continue;
  quiz.role = "group";
  quiz.ariaLive = "polite"; // Reads each response aloud for people who use a screen reader.
  const options = optionsOf(step);
  quiz.querySelectorAll(".why").forEach((why, i) => options[i].after(why)); // Each response goes right below its answer.
  quiz.append(make("p", "more hint"));
  for (const option of options) {
    option.addEventListener("click", () => {
      const right = "right" in option.dataset;
      if (isPrediction(step)) notes.answers[step.id] = { text: option.textContent! };
      else notes.answers[step.id] ??= { text: option.textContent!, right };
      saveNotes(notes);
      if (right && !isPrediction(step)) settle(step.id);
      reveal(step, option);
    });
  }
  if (isPrediction(step)) continue;
  const stuck = button("Show me the explanation", () => {
    settle(step.id);
    options.find((option) => "right" in option.dataset)!.focus(); // This button is gone now.
  });
  stuck.className = "stuck";
  quiz.append(stuck);
}

const milestones = await orExplain(fetchMilestones());
/** The copies that are ready, and those that are still on their way, by how many stories they had practiced on. */
const opened = new Map<number, Transformer>([[MOMENTS.at(-1)!, model]]);
const opening = new Map<number, Promise<Transformer>>();

async function openCopy(practiced: number): Promise<Transformer> {
  if (opened.has(practiced)) return opened.get(practiced)!;
  if (!opening.has(practiced)) opening.set(practiced, fetchModel(milestones.find((each) => each.practiced === practiced)));
  try {
    const copy = await opening.get(practiced)!;
    opened.set(practiced, copy);
    return copy;
  } finally {
    opening.delete(practiced); // If it failed, the next try starts afresh.
  }
}

/** Shows the moment where the slider is, and fetches the others meanwhile, so that the slider moves smoothly. */
async function startPractice(): Promise<void> {
  await showMoment(Number(slider.value));
  for (const practiced of MOMENTS) await openCopy(practiced).catch(() => {}); // It is tried again when someone goes there.
}

const findings = await fetchFindings();
if (findings) fillIn(findings);

const slider = find<HTMLInputElement>("moment");
slider.max = String(MOMENTS.length - 1);
slider.value = "0";
slider.addEventListener("input", () => showMoment(Number(slider.value)));
find("moments").append(...MOMENTS.map((practiced, i) => button(practiced === 0 ? "Start" : practiced.toLocaleString("en-US"), () => showMoment(i))));

let texts = 0;
find("write").addEventListener("click", () => writeInto(find("written-story"), model, ++texts));
for (const option of document.querySelectorAll<HTMLElement>("[data-after]")) {
  option.addEventListener("click", () => guessAfter(positionOf(option.dataset.after!)));
}
// On a narrow screen, the chart is further down the page.
find("show-answer").addEventListener("click", () => find("answer-explained").scrollIntoView({ behavior: "smooth", block: "nearest" }));
find("compare-anns").addEventListener("click", () => compareWords(ANN_PAIR));

// Large chatbots: match each feature to a model.
for (const feature of document.querySelectorAll<HTMLElement>("#match [data-fits]")) {
  const reason = feature.querySelector("p")!;
  const verdict = make("p");
  verdict.role = "status"; // Reads the response aloud for people who use a screen reader.
  const models = [["tiny", "Tiny model"], ["large", "Large chatbot"], ["both", "Both"]].map(([model, name]) => {
    const option = button(name, () => {
      const right = model === feature.dataset.fits;
      for (const each of models) each.setAttribute("aria-pressed", String(each === option));
      verdict.replaceChildren(make("strong", right ? "right" : "wrong", right ? "✓ That’s right. " : "✗ Not quite. "), right ? reason.textContent! : "Try another answer.");
    });
    option.setAttribute("aria-pressed", "false");
    return option;
  });
  const choices = make("div", "choices", ...models);
  choices.role = "group";
  choices.ariaLabel = feature.querySelector("strong")!.textContent;
  reason.replaceWith(choices, verdict);
}

for (const name of ["explanation", "confusing"] as const) {
  const field = find<HTMLTextAreaElement>(name);
  field.value = notes[name];
  field.addEventListener("input", () => { notes[name] = field.value; saveNotes(notes); });
}
/** Asks for the student's own explanation first, but they can also choose to go straight to ours. */
function askFirst(ask: boolean): void {
  find("write-first").textContent = ask ? "Write your explanation first. Then you can compare it with ours." : "";
  find("show-sample").hidden = !ask;
}
function showOurs(): void {
  askFirst(false);
  find("ours").hidden = false;
  find("ours").scrollIntoView({ behavior: "smooth", block: "nearest" });
}
find("compare").addEventListener("click", () => {
  if (notes.explanation.trim()) return showOurs();
  askFirst(true);
  find("explanation").focus();
});
find("show-sample").addEventListener("click", showOurs);
find("copy").addEventListener("click", async () => {
  const text = writeUp(notes, names);
  find("copied").textContent = await navigator.clipboard.writeText(text).then(() => "Copied. Paste it into a message.", () => "Your browser doesn’t allow copying. Please select your text and copy it yourself.");
});

const go = (by: number) => { location.hash = steps[steps.findIndex(({ id }) => id === notes.step) + by].id; };
find("back").addEventListener("click", () => go(-1));
find("onward").addEventListener("click", () => go(1));
find("over").addEventListener("click", () => {
  if (!confirm("Start over and clear your progress and saved notes?")) return;
  notes = freshNotes(steps[0].id);
  saveNotes(notes);
  history.replaceState(null, "", location.pathname);
  location.reload();
});
addEventListener("hashchange", () => {
  show(location.hash.slice(1));
  scrollTo({ top: find("steps").offsetTop - 16 });
});

find("rules").append(make("p", "", RULES_ORIGIN), rulesList());
buildStages(model.layers.length, showLayer);
find("lab").hidden = false;
show(location.hash.slice(1) || notes.step);
