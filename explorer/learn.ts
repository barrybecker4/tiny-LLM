// Watch it learn: brings back the model as it was at any moment during training.

import { QUESTION_KINDS } from "../model/stories.ts";
import { createRandom, pick } from "../model/random.ts";
import { LONGEST_TEXT, type Transformer } from "../model/transformer.ts";
import { decode, encode, END, WORDS } from "../model/words.ts";
import { PEOPLE } from "../model/world.ts";
import { chancesAfter, rollDice } from "../model/writer.ts";
import { buildAsker, type Asked } from "./asker.ts";
import { lineChart, type LineChart } from "./chart.ts";
import { KIND_NAMES, type Findings } from "./findings.ts";
import { judge } from "./grammar.ts";
import { guessBars, guessKey } from "./guesses.ts";
import { button, find, make, percent } from "./page.ts";
import { markColumn, shareTable } from "./table.ts";
import { check, type Verdict } from "./text.ts";
import { best } from "./thought.ts";
import { fetchFindings, fetchMilestones, fetchModel, orExplain } from "./trained.ts";

const SECONDS_PER_SNAPSHOT = 2.5;
type Measured = Findings["learning"]["snapshots"][number];
/** What there is to see, from the snapshot with this many stories on. {proper}, {person}, {holder}, and {object} are the measured shares. */
const CHAPTERS: [number, string][] = [
  [0, "All its numbers are random, so any word may follow any other. It writes gibberish."],
  [500, "Still gibberish. But it has noticed that a question mark is often followed by a place, so it answers even “who” with a place."],
  [2000, "The first proper sentences appear: {proper} in our tests. And it always answers “where” with a place and “who” with a person now, though mostly the wrong one."],
  [5000, "Grammar comes first. In our tests, {proper} of its sentences are proper, but it gets most answers wrong."],
  [20_000, "It writes properly, and starts to learn who has what: it answers {holder} of those questions correctly. But it often mixes people up."],
  [40_000, "In our tests, it answers {person} of the questions about where people are correctly. For objects, that is only {object}. You could do as well with a simple trick, without following the story: say the last place mentioned in a sentence with that object."],
  [80_000, "It answers {person} of the questions about where people are correctly, and {holder} of those about who has an object. To find an object, it has to combine the two, and only {object} of those answers are right."],
  [120_000, "Now it can also combine two facts: who has an object, and where that person is. It answers {object} of the questions about where objects are correctly."],
  [240_000, "It gets at least 97% of each kind of question right. From here on, more stories make little difference."],
];

const play = find("play");
const slider = make("input");
const milestones = await orExplain(fetchMilestones());
const findings = await fetchFindings();
const snapshots = new Map<number, Promise<Transformer>>();
let shown = 0;
let seed = 2;
let asked: Asked | undefined;
let chart: LineChart | undefined;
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
  find("story-so-far").textContent = findings ? chapter(findings.learning.snapshots[i]) : "";
  chart?.mark(i);
  for (const table of document.querySelectorAll<HTMLTableElement>("#skills table")) markColumn(table, i);
  write();
  answerQuestion();
}

function chapter({ practiced, proper, right }: Measured): string {
  const shares = { proper, person: right["where is person"], holder: right["who has thing"], object: right["where is thing"] };
  const text = CHAPTERS.findLast(([from]) => practiced >= from)![1];
  return text.replace(/{(\w+)}/g, (_, name: keyof typeof shares) => percent(shares[name]));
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

/** Keeps the sentences of the story together, and puts each question on its own line, with its answer. */
function drawText(text: string, finished: boolean): void {
  const sentences = judge(text);
  const lines: HTMLElement[] = [];
  let isStory = false;
  let story = "";
  sentences.forEach(({ text, proper, answer }, i) => {
    const pending = !finished && i === sentences.length - 1 && !/[.?]$/.test(text);
    const sentence = make("span", proper || pending ? "" : "improper", text);
    const isQuestion = text.endsWith("?");
    if (isQuestion || !isStory) lines.push(make("p"));
    if (isQuestion) lines.at(-1)!.append(make("small", "", "Question "), sentence, ...(answer ? drawAnswer(answer, check(`${story} ${text}`)) : []));
    else {
      lines.at(-1)!.append(isStory ? "" : make("small", "", "Story "), sentence, " ");
      story = isStory ? `${story} ${text}` : text;
    }
    isStory = !isQuestion;
  });
  if (finished) lines.push(make("p", "hint", "Here it chose “end of text”, the signal to stop writing."));
  find("written").replaceChildren(...lines);
}

/** Only a possible story has a right answer. For others, we leave out the mark. */
function drawAnswer(answer: string, truth: Verdict): (Node | string)[] {
  const isRight = "answer" in truth && truth.answer === answer;
  const mark = "problem" in truth ? "" : make("span", isRight ? "right-mark" : "wrong-mark", isRight ? " ✓ right" : " ✗ wrong");
  return [" ", make("small", "", "Answer "), make("strong", "", answer), mark];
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

/** Shows the scores as a table or as lines. */
function showAs(view: "table" | "lines"): void {
  find("skills").dataset.view = view;
  for (const [i, choice] of [...find("views").children].entries()) choice.setAttribute("aria-pressed", String((i === 1) === (view === "lines")));
}

if (findings) {
  const { snapshots, texts, stories } = findings.learning;
  const columns = milestones.map(({ practiced }) => (practiced < 1000 ? String(practiced) : `${practiced / 1000}k`));
  const proper = { name: "Writes proper sentences", shares: snapshots.map(({ proper }) => proper), group: `What it writes: ${texts} texts of its own` };
  const rightKind = {
    name: "Gives a place or person for the right type of question", shares: snapshots.map(({ rightKind }) => rightKind),
    group: `What it answers: questions about ${stories} test stories`,
  };
  const kinds = QUESTION_KINDS.map((kind) => ({ name: `${KIND_NAMES[kind]} (correct)`, shares: snapshots.map(({ right }) => right[kind]) }));
  const table = shareTable("Stories practiced on", columns, [proper, rightKind, ...kinds], slider);
  chart = lineChart(columns, [proper, ...kinds], (column) => { stop(); show(column); });
  table.append(chart.body);
  find("skills").append(table);
  find("views").append(button("Table", () => showAs("table")), button("Line chart", () => showAs("lines")));
  showAs("table");
  find("measured").textContent = "Test stories were not used during training. Each column is one saved model, and its percentages are averages over many texts or "
    + "questions, not scores for the story below. A “where” question has 8 possible answers and a “who” question 10, so lucky guesses are rare. The number of stories between two saved models gets bigger to the right.";
} else find("skills").append(shareTable("Stories practiced on", milestones.map(({ practiced }) => String(practiced)), [], slider));

find("lab").hidden = false;
buildAsker((heard) => { asked = heard; answerQuestion(); }, true);
show(0);
scrollToColumn();
// Fetch the rest while the visitor looks around, so that the slider moves smoothly.
for (const i of milestones.keys()) await snapshot(i);
