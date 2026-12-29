// Brain surgery: switches off parts of the model, and shows what goes wrong.

import { createRandom } from "../model/random.ts";
import { QUESTION_KINDS, writeStory, type QuestionKind } from "../model/stories.ts";
import type { Transformer } from "../model/transformer.ts";
import { answer, chancesAfter } from "../model/writer.ts";
import { buildAsker, type Asked } from "./asker.ts";
import { KIND_NAMES, NOTABLE, type Findings, type PerKind } from "./findings.ts";
import { guessCard, guessKey } from "./guesses.ts";
import { button, find, finding, labelOf, make, percent } from "./page.ts";
import { nameOf, partsOf, switchOff, type Part } from "./parts.ts";
import { best, type Guess } from "./thought.ts";
import { fetchFindings, fetchModel, orExplain } from "./trained.ts";

/** A loss smaller than this could be luck. */
const DAMAGE = 0.05;
const TEST_STORIES = 300;

const model = await orExplain(fetchModel());
const findings = await fetchFindings();
const parts = partsOf(model);
const tiles = parts.map((part, i) => makeTile(part, i));
const off = new Set<number>();
let patient = model;
let asked: Asked | undefined;

/** A switch for one part, with a small bar for each kind of question. */
function makeTile(part: Part, i: number): HTMLButtonElement {
  const tile = button("", () => flip(i));
  const name = part.kind === "head" ? `Head ${part.head + 1}` : part.kind === "network" ? "Detectors" : "Position";
  tile.append(make("span", "", name));
  if (!findings) return tile;
  const { right } = findings.surgery.parts[i];
  tile.append(make("span", "bars", ...QUESTION_KINDS.map((kind) => {
    const bar = make("i", isDamaged(kind, right[kind]) ? "damaged" : "");
    bar.style.setProperty("--share", String(right[kind]));
    return bar;
  })));
  tile.ariaLabel = `${nameOf(part)}. Without it: ${QUESTION_KINDS.map((kind) => `${KIND_NAMES[kind]} ${percent(right[kind])}`).join(", ")}`;
  for (const event of ["pointerenter", "focus", "click"]) tile.addEventListener(event, () => showValues(part, right));
  return tile;
}

/** Writes the exact numbers of one card below the legend. This works with a mouse, a keyboard, and a finger. */
function showValues(part: Part, right: PerKind): void {
  const { whole } = findings!.surgery;
  find("card-values").replaceChildren(make("strong", "", `Without ${nameOf(part).toLowerCase()}: `),
    ...QUESTION_KINDS.flatMap((kind) => [make("span", isDamaged(kind, right[kind]) ? "damage" : "", `${KIND_NAMES[kind]} ${change(whole[kind], right[kind])}`), " "]));
}

function change(before: number, after: number): string {
  return `${percent(before)} → ${percent(after)}`;
}

/** Shows which of the three bars belongs to which kind of question. */
function drawLegend(): void {
  find("bars-legend").append(...QUESTION_KINDS.map((shown) =>
    make("li", "", make("span", "bars", ...QUESTION_KINDS.map((kind) => make("i", kind === shown ? "shown" : ""))), KIND_NAMES[shown])));
  find("card-values").textContent = "Point at a card, tap it, or move to it with the Tab key to see its exact percentages.";
}

function isDamaged(kind: QuestionKind, share: number): boolean {
  return findings !== undefined && findings.surgery.whole[kind] - share > DAMAGE;
}

function flip(i: number): void {
  if (!off.delete(i)) off.add(i);
  operate();
}

/** Switches off exactly the chosen parts, and shows how the model does now. */
function operate(): void {
  patient = switchOff(model, [...off].map((i) => parts[i]));
  tiles.forEach((tile, i) => tile.setAttribute("aria-pressed", String(off.has(i))));
  const names = [...off].map((i) => nameOf(parts[i]));
  find("patient-title").textContent = names.length === 0 ? "Nothing is switched off" : names.length < 3 ? `Off: ${names.join(" and ")}` : `${names.length} parts are off`;
  find("restore").hidden = off.size === 0;
  drawAnswers();
  score();
}

function drawAnswers(): void {
  find("answers").hidden = find("verdict").hidden = !asked;
  if (!asked) return;
  const { words, truth } = asked;
  const name = ({ word }: Guess) => `“${labelOf(word)}”, which is ${"answer" in truth && word === truth.answer ? "right" : "wrong"}`;
  const [before, after] = [model, patient].map((each) => best(chancesAfter(each, words)));
  find("answers").replaceChildren(guessCard("Every part working", before), ...(off.size > 0 ? [guessCard("After your surgery", after)] : []), guessKey(before.length));
  find("verdict").textContent = off.size === 0 ? `The answer is ${name(before[0])}. Switch off a part to see if this changes.`
    : before[0].word === after[0].word ? `The answer is still ${name(after[0])}. But that is only one story.`
      : `The answer was ${name(before[0])}. Now it is ${name(after[0])}.`;
}

/** Shows how many answers are right now. One missing part was measured before. Other combinations we test here and now. */
async function score(): Promise<void> {
  if (off.size < 2 && findings) {
    const { whole, parts, stories } = findings.surgery;
    drawScores(off.size === 0 ? whole : parts[[...off][0]].right);
    find("measured").textContent = `Measured on ${stories.toLocaleString("en-US")} test stories, just like the cards.`;
    return;
  }
  const tested = patient;
  const random = createRandom(1); // Always the same stories, so that you can compare one surgery with another.
  const right: PerKind = { "where is person": 0, "who has thing": 0, "where is thing": 0 };
  const total = { ...right };
  for (let i = 0; i < TEST_STORIES; i++) {
    const { text, question, kind, answer: truth } = writeStory(random, "test");
    total[kind]++;
    if (answer(tested, text, question) === truth) right[kind]++;
    if (i % 10 !== 9) continue;
    drawScores(Object.fromEntries(QUESTION_KINDS.map((kind) => [kind, right[kind] / Math.max(1, total[kind])])) as PerKind);
    find("measured").textContent = i + 1 < TEST_STORIES ? `Testing: ${i + 1} of ${TEST_STORIES} stories…` : `Measured just now. For combinations, we use only ${TEST_STORIES} test stories, so that the results appear faster. The cards still show what happens without a single part.`;
    await new Promise((resolve) => setTimeout(resolve, 0)); // Gives the browser a moment to draw.
    if (patient !== tested) return; // Another surgery has started.
  }
}

function drawScores(now: PerKind): void {
  find("scores-explained").textContent = "These percentages are shares of right answers, not chances."
    + (off.size > 0 && findings ? ` They show the accuracy with every part working → the accuracy now.` : "");
  find("scores").replaceChildren(...QUESTION_KINDS.map((kind) => {
    const bar = make("i");
    bar.style.setProperty("--chance", String(now[kind]));
    const share = off.size > 0 && findings ? change(findings.surgery.whole[kind], now[kind]) : percent(now[kind]);
    return make("span", isDamaged(kind, now[kind]) ? "guess damaged" : "guess", make("span", "", KIND_NAMES[kind]), make("span", "", bar), make("span", "", share));
  }));
}

/** The conclusions are ours, but every number comes from the measurements. */
function drawFindings({ surgery: { whole, parts: measured, gentle, stories } }: Findings): void {
  const without = (part: Part) => measured.find((each) => nameOf(each.part) === nameOf(part))!;
  const tryIt = (part: Part) => button(`Switch off ${nameOf(part).toLowerCase()}`, () => {
    off.clear();
    flip(parts.findIndex((each) => nameOf(each) === nameOf(part)));
    find("board-title").scrollIntoView({ behavior: "smooth" });
  });
  const [person, holder, thing] = QUESTION_KINDS;
  const spare = measured.filter(({ right }) => !QUESTION_KINDS.some((kind) => isDamaged(kind, right[kind]))).length;
  const { whoWentWhere, secondStep, onlyLooks, misleading } = NOTABLE;
  const [went, step, looks, misled] = [whoWentWhere, secondStep, onlyLooks, misleading].map(without);
  find("found").append(
    finding("One head notes who went where", `In “Bill went to the garden”, the word “garden” uses this head to look back at `
      + `“Bill”. Without it, “${KIND_NAMES[person]}” falls from ${percent(whole[person])} to ${percent(went.right[person])}, and `
      + `“${KIND_NAMES[thing]}” to ${percent(went.right[thing])}. “${KIND_NAMES[holder]}” only falls to ${percent(went.right[holder])}, `
      + `because places don’t matter for that.`, tryIt(whoWentWhere)),
    finding("One head only matters for the hardest question", `Finding an object takes two steps: who has it, and where that `
      + `person is. Without this head, “${KIND_NAMES[thing]}” falls from ${percent(whole[thing])} to ${percent(step.right[thing])}. `
      + `The questions that take one step hardly change.`, tryIt(secondStep)),
    finding("Looking is not proof", `This head seems to do all the work. On average across our ${stories.toLocaleString("en-US")} test stories, `
      + `the final “?” spends ${percent(looks.looksAtAnswer)} of this head’s attention on the right answer, more than in any other head. In a single story it can `
      + `be more: it is 96% for the example story on “Follow a thought”. But switch it off, and hardly anything happens: `
      + `“${KIND_NAMES[thing]}” goes from ${percent(whole[thing])} to ${percent(looks.right[thing])}.`, tryIt(onlyLooks)),
    finding("Even surgery can fool you", `Without this head, “${KIND_NAMES[holder]}” falls to ${percent(misled.right[holder])}. So is `
      + `that its job? We also tried something else. Instead of removing this head’s contribution, we made it contribute the same average list of `
      + `numbers for every story. Now “${KIND_NAMES[holder]}” is back at ${percent(gentle.misleading[holder])}, and it is “${KIND_NAMES[thing]}” that falls, to `
      + `${percent(gentle.misleading[thing])}. The head clearly matters, but `
      + "we can’t say yet what it is for. The other three findings hold both ways.", tryIt(misleading)),
  );
  find("spare").textContent = `The model can do without most of its parts, one at a time: ${spare} of the ${measured.length} can `
      + `be missing without lowering the accuracy by more than 5 percentage points on any question.`;
}

function buildBoard({ shape }: Transformer): void {
  const rows = Array.from({ length: shape.layers }, (_, layer) => make("div", "layer", make("span", "", `Layer ${layer + 1}`),
    ...tiles.filter((_, i) => { const part = parts[i]; return part.kind !== "order" && part.layer === layer; })));
  find("parts").append(make("div", "layer", make("span", "", "Before layer 1"), tiles[0]), ...rows);
}

find("restore").addEventListener("click", () => { off.clear(); operate(); });
find("lab").hidden = false;
buildBoard(model);
if (findings) {
  drawLegend();
  drawFindings(findings);
}
buildAsker((heard) => { asked = heard; drawAnswers(); }, true);
operate();
