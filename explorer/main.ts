// The explorer: runs the real trained model in your browser, and lets you follow what happens inside.

import { createRandom } from "../model/random.ts";
import { record } from "../model/recorder.ts";
import { openSnapshot } from "../model/snapshot.ts";
import { writeStory } from "../model/stories.ts";
import type { Transformer } from "../model/transformer.ts";
import { encode, WORDS } from "../model/words.ts";
import { PEOPLE, PLACES, THINGS } from "../model/world.ts";
import { drawHeads } from "./heads.ts";
import { button, find, make, percent } from "./page.ts";
import { buildStages, drawStages } from "./stages.ts";
import { buildStory, drawStory, sentencesOf } from "./story.ts";
import { check, fixCapitals, questionsAbout, splitQuestion, unknownWords } from "./text.ts";
import { bestGuesses, mostSeen, settlesAt, shares, type Thought } from "./thought.ts";

const FIRST_TEXT =
  "Ann took the ball to the kitchen. Ann gave the ball to Bill. Bill went to the garden. Where is the ball?";
const SECONDS_PER_LAYER = 2;

const input = find<HTMLTextAreaElement>("text");
const problem = find("problem");
const thinking = find("thinking");
const play = find("play");
const model = await openTrained();
const layers = model.layers.length;
const random = createRandom(Date.now());
let thought: Thought;
let timer: ReturnType<typeof setInterval> | undefined;

async function openTrained(): Promise<Transformer> {
  const load = async (file: string) => {
    const response = await fetch(new URL(`../trained/${file}`, import.meta.url));
    if (!response.ok) throw new Error(`Could not load ${file}.`);
    return response.json();
  };
  try {
    const milestones = await load("milestones.json");
    return openSnapshot(await load(milestones.at(-1).file));
  } catch (error) {
    find("loading").textContent = "The trained model could not be opened. Is trained/ there? To make one, run: npm run train";
    throw error;
  }
}

/** Lets the model read whatever is in the text box. */
function read(): void {
  stop();
  const text = fixCapitals(input.value.trim());
  drawQuestions(text);
  const unknown = unknownWords(text);
  problem.textContent = "";
  thinking.hidden = true;
  if (text === "") return void (problem.textContent = "Write a story, or press “New story”.");
  if (unknown.length > 0) {
    const names = unknown.map((word) => `“${word}”`).join(", ");
    problem.textContent = `The model has never seen ${names}. Open “Words you can use” to see the words it knows.`;
    return;
  }
  const words = encode(text);
  try {
    thought = { words, recording: record(model, words), from: words.length - 1, layer: 0 };
  } catch (error) {
    return void (problem.textContent = (error as Error).message); // The text is too long.
  }
  thinking.hidden = false;
  buildStory(words, (from) => show({ from }));
  // Start at the most interesting moment: the layer in which the answer takes the lead.
  show({ layer: Math.max(1, settlesAt(thought)) });
}

/** Moves to another moment in the model's thinking, and draws it. */
function show(change: Partial<Thought>, keepPlaying = false): void {
  if (!keepPlaying) stop();
  thought = { ...thought, ...change };
  if (change.layer !== undefined && !("head" in change)) thought.head = undefined; // Every layer has its own heads.
  drawStory(thought);
  drawStages(thought);
  drawHeads(thought, (head) => show({ head }));
  describe();
}

/** Says in words what the picture shows. */
function describe(): void {
  const { words, from, layer, head } = thought;
  const word = `“${WORDS[words[from]]}”`;
  const guess = (at: number) => `“${bestGuesses(thought, at, 1)[0].word}”`;
  const isLast = from === words.length - 1;
  const looker = head === undefined ? `Layer ${layer}` : `Layer ${layer}, head ${head + 1}`;
  find("where-title").textContent = layer === 0 ? `Before layer 1: ${word} is on its own` : `${looker}: where does ${word} look?`;
  find("guess-title").textContent = isLast && WORDS[words[from]] === "?" ? "Its answer, layer by layer" : `Its guess for the word after ${word}`;

  if (layer === 0) {
    find("narration").textContent = `${word} hasn’t looked at anything yet. All it knows is which word it is, and that it is `
      + `word number ${from + 1}. If the model had to guess now, it would say ${guess(0)}.`;
  } else {
    const all = shares(thought);
    const sentences = sentencesOf(words);
    const seen = mostSeen(all, 2).filter((i) => all[i] >= 0.05).map((i) => {
      const sentence = sentences.findIndex((positions) => positions.includes(i)) + 1;
      return i === from ? `itself (${percent(all[i])})` : `“${WORDS[words[i]]}” in sentence ${sentence} (${percent(all[i])})`;
    });
    const change = guess(layer - 1) === guess(layer) ? `its best guess is still ${guess(layer)}`
      : `its best guess changes from ${guess(layer - 1)} to ${guess(layer)}`;
    find("narration").textContent = `It looks most at ${seen.join(", then at ")}. After this layer, ${change}.`;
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
    verdict.replaceChildren("Really, the next word is ", make("strong", "", `“${really}”`), `. The model gave it ${percent(chance)}. `
      + (chance < 0.5 ? "Many words in a story can’t be predicted, because nobody knows who will do what next." : ""));
    return;
  }
  if (WORDS[words[from]] !== "?") return void verdict.replaceChildren("End your text with a question to get an answer.");
  const truth = check(fixCapitals(input.value.trim()));
  if ("problem" in truth) {
    verdict.replaceChildren(make("strong", "", "This can’t be checked. "),
      `The story breaks a rule of the tiny world, or doesn’t say enough, so the model may well be confused. ${truth.problem}`);
  } else if (truth.answer === guess.word) {
    verdict.replaceChildren(make("strong", "", "✓ That’s right. "), "A separate program that follows the rules of the world agrees.");
  } else {
    verdict.className = "wrong";
    verdict.replaceChildren(make("strong", "", "✗ That’s wrong. "), `The right answer is “${truth.answer}”. Its attention may show what misled it.`);
  }
}

/** Offers a question about everyone and everything in the story. */
function drawQuestions(text: string): void {
  const { story, question } = splitQuestion(text);
  find("questions").replaceChildren(...questionsAbout(story).map((suggestion) => {
    const chip = button(suggestion, () => { setText(`${story} ${suggestion}`); });
    chip.setAttribute("aria-pressed", String(suggestion === question));
    return chip;
  }));
}

function setText(text: string): void {
  input.value = text;
  read();
}

function stop(): void {
  clearInterval(timer);
  timer = undefined;
  play.textContent = "Watch it think";
}

function start(): void {
  show({ layer: 0 });
  play.textContent = "Stop";
  timer = setInterval(() => {
    show({ layer: thought.layer + 1 }, true);
    if (thought.layer === layers) stop();
  }, SECONDS_PER_LAYER * 1000);
}

function buildWordBank(): void {
  const others = WORDS.filter((word) => ![...PEOPLE, ...PLACES, ...THINGS, "<end>"].includes(word));
  const groups = { People: PEOPLE, Places: PLACES, Things: THINGS, Others: others };
  find("word-bank").replaceChildren(...Object.entries(groups).map(([name, words]) =>
    make("div", "", make("span", "", name), ...words.map((word) => button(word, () => {
      const { selectionStart, selectionEnd, value } = input;
      const space = selectionStart > 0 && !/\s$/.test(value.slice(0, selectionStart)) && !/[.?]/.test(word) ? " " : "";
      input.setRangeText(space + word, selectionStart, selectionEnd, "end");
      read();
    })))));
}

document.addEventListener("keydown", (event) => {
  if (event.target === input || thinking.hidden || event.metaKey || event.ctrlKey || event.altKey) return;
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
input.addEventListener("input", read);
play.addEventListener("click", () => (timer === undefined ? start() : stop()));
find("new-story").addEventListener("click", () => {
  const { text, question } = writeStory(random, "test"); // Test stories are ones it has never practiced on.
  setText(`${text} ${question}`);
});

find("loading").hidden = true;
buildWordBank();
buildStages(layers, (layer) => show({ layer }));
setText(FIRST_TEXT);
