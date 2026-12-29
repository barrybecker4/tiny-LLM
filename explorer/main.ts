// The explorer: runs the real trained model in your browser, and lets you follow what happens inside.

import { record } from "../model/recorder.ts";
import { WORDS } from "../model/words.ts";
import { buildAsker, type Asked } from "./asker.ts";
import { drawHeads } from "./heads.ts";
import { find, labelOf, make, percent } from "./page.ts";
import { openSession, savePlace } from "./session.ts";
import { buildStages, drawStages } from "./stages.ts";
import { buildStory, drawStory, sentencesOf } from "./story.ts";
import type { Verdict } from "./text.ts";
import { bestGuesses, mostSeen, settlesAt, shares, type Thought } from "./thought.ts";
import { fetchModel, orExplain } from "./trained.ts";

const SECONDS_PER_LAYER = 2;

const thinking = find("thinking");
const play = find("play");
const model = await orExplain(fetchModel());
const layers = model.layers.length;
let thought: Thought;
let truth: Verdict;
/** Why we chose the layer that you see, unless you chose it yourself. */
let whyHere = "";
let timer: ReturnType<typeof setInterval> | undefined;

/** Lets the model read a text. */
function read(asked?: Asked): void {
  stop();
  thinking.hidden = !asked;
  if (!asked) return;
  const { words } = asked;
  truth = asked.truth;
  const { at, layer, head } = openSession().place;
  thought = { words, recording: record(model, words), from: at ?? words.length - 1, layer: layer ?? 0, head };
  // Without a layer from another page, start at the most interesting moment: when the answer takes the lead.
  const settled = settlesAt(thought);
  thought.layer = layer ?? Math.max(1, settled);
  whyHere = layer !== undefined ? "" : `Showing layer ${thought.layer}, ` + (settled === 0 ? `although “${finalGuess()}” was the top guess from the start.`
    : `where “${finalGuess()}” became and remained the top guess. Click “Before layer 1” to start at the beginning.`);
  buildStory(words, (from) => show({ from }));
  draw();
}

/** Moves to another moment in the model's thinking, and draws it. */
function show(change: Partial<Thought>, keepPlaying = false): void {
  if (!keepPlaying) stop();
  thought = { ...thought, ...change };
  if (change.layer !== undefined && !("head" in change)) thought.head = undefined; // Every layer has its own heads.
  whyHere = "";
  savePlace({ at: thought.from, layer: thought.layer, head: thought.head });
  draw();
}

function finalGuess(): string {
  return labelOf(bestGuesses(thought, layers, 1)[0].word);
}

function draw(): void {
  drawStory(thought);
  drawStages(thought);
  drawHeads(thought, (head) => show({ head }));
  describe();
}

/** Says in words what the picture shows. */
function describe(): void {
  const { words, from, layer, head } = thought;
  const word = `“${labelOf(WORDS[words[from]])}”`;
  const guess = (at: number) => `“${labelOf(bestGuesses(thought, at, 1)[0].word)}”`;
  const isLast = from === words.length - 1;
  const looker = head === undefined ? `layer ${layer}` : `layer ${layer}, head ${head + 1}`;
  find("where-title").textContent = layer === 0 ? `Before layer 1: ${word} is on its own` : `Attention during ${looker}: which words ${word} draws on`;
  find("why-here").textContent = whyHere;
  find("back").hidden = isLast;
  find("back").textContent = `Back to ${WORDS[words.at(-1)!] === "?" ? "the question" : "the last word"}`;
  find("guess-title").textContent = isLast ? "Prediction: chance of each next word" : `Prediction: chance of each word after ${word}`;

  if (layer === 0) {
    find("narration").textContent = `${word} has only its starting row so far: which word it is, and that it is `
      + `position ${from + 1}, where each word and punctuation mark counts. If the model had to guess the next word now, it would say ${guess(0)}.`;
  } else {
    const all = shares(thought);
    const sentences = sentencesOf(words);
    const seen = mostSeen(all, 2).filter((i) => all[i] >= 0.05).map((i) => {
      const sentence = sentences.findIndex((positions) => positions.includes(i)) + 1;
      return i === from ? `itself (${percent(all[i])})` : `“${labelOf(WORDS[words[i]])}” in sentence ${sentence} (${percent(all[i])})`;
    });
    const change = guess(layer - 1) === guess(layer) ? `its best next-word guess is still ${guess(layer)}`
      : `its best next-word guess changes from ${guess(layer - 1)} to ${guess(layer)}`;
    find("narration").textContent = `Its strongest matches are ${seen.join(", then ")}. After this layer, ${change}.`;
  }
  drawVerdict();
}

/** Compares the model's last guess with what really comes next, or with the right answer. */
function drawVerdict(): void {
  const { words, from } = thought;
  const guess = bestGuesses(thought, layers, 1)[0];
  const verdict = find("verdict");
  verdict.className = "";
  if (from < words.length - 1) {
    const really = WORDS[words[from + 1]];
    const chance = bestGuesses(thought, layers, WORDS.length).find(({ word }) => word === really)!.chance;
    verdict.replaceChildren("Really, the next word is ", make("strong", "", `“${labelOf(really)}”`), `. The model gave it ${percent(chance)}. `
      + (chance < 0.5 ? "Many words in a story can’t be predicted, because nobody knows who will do what next." : ""));
    return;
  }
  if (WORDS[words[from]] !== "?") return void verdict.replaceChildren("End your text with a question to get an answer.");
  if ("problem" in truth) {
    verdict.replaceChildren(make("strong", "", "This can’t be checked. "),
      `${truth.problem} The model still picks a next word, even when the story doesn’t contain the answer or breaks a rule. `
      + "A high percentage doesn’t mean the answer is correct.");
  } else if (truth.answer === guess.word) {
    verdict.className = "right";
    verdict.replaceChildren(make("strong", "", "✓ That’s right. "), "We confirmed this answer with a program that tracks where each person and thing is.");
  } else {
    verdict.className = "wrong";
    verdict.replaceChildren(make("strong", "", "✗ That’s wrong. "), `The right answer is “${truth.answer}”. Its attention may show what misled it.`);
  }
}

function stop(): void {
  clearInterval(timer);
  timer = undefined;
  play.textContent = "Watch it work";
}

function start(): void {
  show({ layer: 0 });
  play.textContent = "Stop";
  timer = setInterval(() => {
    show({ layer: thought.layer + 1 }, true);
    if (thought.layer === layers) stop();
  }, SECONDS_PER_LAYER * 1000);
}

document.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLTextAreaElement || thinking.hidden || event.metaKey || event.ctrlKey || event.altKey) return;
  const { from, layer, words } = thought;
  const moves: Record<string, Partial<Thought>> = {
    ArrowLeft: { from: Math.max(0, from - 1) },
    ArrowRight: { from: Math.min(words.length - 1, from + 1) },
    ArrowUp: { layer: Math.max(0, layer - 1) },
    ArrowDown: { layer: Math.min(layers, layer + 1) },
  };
  if (!(event.key in moves)) return;
  event.preventDefault();
  show(moves[event.key]);
});
find("back").addEventListener("click", () => {
  show({ from: thought.words.length - 1 });
  document.querySelector<HTMLElement>("#story [aria-pressed='true']")?.focus(); // This button is gone now.
});
play.addEventListener("click", () => (timer === undefined ? start() : stop()));

buildStages(layers, (layer) => show({ layer }));
buildAsker(read, false);
