// Watch it learn: brings back the model as it was at any moment during training.

import type { QuestionKind } from "../model/stories.ts";
import { createRandom, pick } from "../model/random.ts";
import { LONGEST_TEXT, type Transformer } from "../model/transformer.ts";
import { decode, encode, END, WORDS } from "../model/words.ts";
import { PEOPLE } from "../model/world.ts";
import { chancesAfter, rollDice } from "../model/writer.ts";
import { buildAsker, type Asked } from "./asker.ts";
import { judge } from "./grammar.ts";
import { guessBars, guessKey } from "./guesses.ts";
import { find, make } from "./page.ts";
import { markColumn, shareTable } from "./table.ts";
import { best } from "./thought.ts";
import { fetchFindings, fetchMilestones, fetchModel, orExplain } from "./trained.ts";

const SECONDS_PER_SNAPSHOT = 2.5;
const EXAMPLES: Record<QuestionKind, string> = {
  "where is person": "Where is Ann?", "who has thing": "Who has the ball?", "where is thing": "Where is the ball?",
};
/** What there is to see, from the snapshot with this many stories on. These follow from the measurements in the table. */
const CHAPTERS: [number, string][] = [
  [0, "All its numbers are random, so any word may follow any other. It writes gibberish."],
  [500, "Still gibberish. But it has noticed that a question mark is often followed by a place, so it answers even “who” with a place."],
  [2000, "The first proper sentences appear. And it always answers “where” with a place and “who” with a person now, though mostly the wrong one."],
  [5000, "Grammar comes first. Most of its sentences are proper long before most of its answers are right."],
  [20_000, "It writes properly, and starts to learn who has what. But it often mixes people up."],
  [40_000, "It knows where people are. But it finds the ball only about half the time, which a lazy shortcut can do too."],
  [80_000, "It knows where people are and who has what. “Where is the ball?” takes both, and that is only starting to work."],
  [120_000, "Now it can take two steps: find out who has the ball, and then where that person is."],
  [240_000, "It gets nearly everything right. From here on, more stories make little difference."],
];

const play = find("play");
const slider = make("input");
const milestones = await orExplain(fetchMilestones());
const snapshots = new Map<number, Promise<Transformer>>();
let shown = 0;
let seed = 2;
let asked: Asked | undefined;
let timer: ReturnType<typeof setInterval> | undefined;

function snapshot(i: number): Promise<Transformer> {
  if (!snapshots.has(i)) snapshots.set(i, orExplain(fetchModel(milestones[i])));
  return snapshots.get(i)!;
}

/** Goes to another snapshot. */
function show(i: number): void {
  shown = i;
  const { practiced } = milestones[i];
  const stories = practiced.toLocaleString("en-US");
  slider.value = String(i);
  slider.setAttribute("aria-valuetext", `${stories} stories`);
  find("moment").textContent = practiced === 0 ? "Before any practice" : `After practicing on ${stories} stories`;
  find("story-so-far").textContent = CHAPTERS.findLast(([from]) => practiced >= from)![1];
  for (const table of document.querySelectorAll<HTMLTableElement>("#skills table")) markColumn(table, i);
  write();
  answerQuestion();
}

/** On a narrow screen, the table is wider than the page. This brings the current column into view. */
function scrollToColumn(): void {
  const cell = document.querySelector<HTMLElement>("#skills thead .current");
  if (cell) find("skills").scrollLeft = cell.offsetLeft - find("skills").clientWidth / 2;
}

/** Lets this snapshot make up a text, and shows every word as soon as it is there. */
async function write(): Promise<void> {
  const [snapshotShown, seedShown] = [shown, seed];
  const model = await snapshot(shown);
  const random = createRandom(seed);
  const choose = rollDice(random);
  const words = encode(pick(random, PEOPLE));
  while (words.length < LONGEST_TEXT && WORDS[words.at(-1)!] !== END) {
    if (shown !== snapshotShown || seed !== seedShown) return; // Someone has moved on.
    words.push(choose(chancesAfter(model, words)));
    drawText(decode(words), false);
    await pause();
  }
  drawText(decode(words), true);
}

/** Keeps the sentences of the story together, and puts each question on its own line. */
function drawText(text: string, finished: boolean): void {
  const sentences = judge(text);
  const lines: HTMLElement[] = [];
  let isStory = false;
  sentences.forEach(({ text, proper, answer }, i) => {
    const pending = !finished && i === sentences.length - 1 && !/[.?]$/.test(text);
    const sentence = make("span", proper || pending ? "" : "improper", text);
    const isQuestion = text.endsWith("?");
    if (isQuestion || !isStory) lines.push(make("p"));
    lines.at(-1)!.append(sentence, " ", isQuestion ? make("strong", "", answer ?? "") : "");
    isStory = !isQuestion;
  });
  if (finished) lines.push(make("p", "hint", "Here it chose “end of text”, the signal to stop writing."));
  find("written").replaceChildren(...lines);
}

async function answerQuestion(): Promise<void> {
  find("answers").hidden = find("verdict").hidden = !asked;
  if (!asked) return;
  const [snapshotShown, { words, truth }] = [shown, asked];
  const model = await snapshot(shown);
  if (shown !== snapshotShown || words !== asked?.words) return;
  const guesses = best(chancesAfter(model, words));
  const right = "answer" in truth ? truth.answer : "";
  find("answers").replaceChildren(...guessBars(guesses, guesses[0].word, right), guessKey(guesses.length, "the model’s guess, ✓ = the right answer"));
  const isRight = guesses[0].word === right;
  find("verdict").className = isRight ? "" : "wrong";
  find("verdict").replaceChildren(make("strong", "", isRight ? "✓ That’s right." : "✗ That’s wrong."), isRight ? "" : ` The right answer is “${right}”.`);
}

/** Gives the browser a moment to draw the page. */
function pause(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function stop(): void {
  clearInterval(timer);
  timer = undefined;
  play.textContent = "Watch it learn";
}

function start(): void {
  show(0);
  scrollToColumn();
  play.textContent = "Stop";
  timer = setInterval(() => {
    show(shown + 1);
    scrollToColumn();
    if (shown === milestones.length - 1) stop();
  }, SECONDS_PER_SNAPSHOT * 1000);
}

slider.type = "range";
slider.id = "snapshot";
slider.max = String(milestones.length - 1);
slider.setAttribute("aria-label", "How many stories the model has practiced on");
slider.addEventListener("input", () => { stop(); show(Number(slider.value)); });
play.addEventListener("click", () => (timer === undefined ? start() : stop()));
find("another-text").addEventListener("click", () => { seed++; write(); });

const columns = milestones.map(({ practiced }) => (practiced < 1000 ? String(practiced) : `${practiced / 1000}k`));
const findings = await fetchFindings();
const snapshotsMeasured = findings?.learning.snapshots ?? [];
find("skills").append(shareTable("Stories practiced on", columns, findings ? [
  { name: "Writes proper sentences", shares: snapshotsMeasured.map(({ proper }) => proper) },
  { name: "Answers with the right kind of word", shares: snapshotsMeasured.map(({ rightKind }) => rightKind) },
  ...Object.entries(EXAMPLES).map(([kind, name]) => ({ name, shares: snapshotsMeasured.map(({ right }) => right[kind as QuestionKind]) })),
] : [], slider));
if (findings) {
  find("measured").textContent = `The percentages say how many sentences were proper, and how many answers were right. Each column is a snapshot, scored on ${findings.learning.stories} test stories and on ${findings.learning.texts} `
    + "texts it wrote itself. A “where” question has 8 possible answers and a “who” question 10, so lucky guesses are rare.";
}

find("lab").hidden = false;
buildAsker((heard) => { asked = heard; answerQuestion(); }, true);
show(milestones.findIndex(({ practiced }) => practiced >= 5000));
scrollToColumn();
// Fetch the rest while the visitor looks around, so that the slider moves smoothly.
for (const i of milestones.keys()) await snapshot(i);
