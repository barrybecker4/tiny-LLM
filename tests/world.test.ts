import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { createRandom } from "../model/random.ts";
import { QUESTION_KINDS, setOf, writeStory, type Story, type StorySet } from "../model/stories.ts";
import { decode, encode, END, WORDS } from "../model/words.ts";
import { World } from "../model/world.ts";
import { answerFromText, findMistake } from "./checker.ts";
import { score, SHORTCUTS } from "./shortcuts.ts";

function writeStories(seed: number, set: StorySet, count: number): Story[] {
  const random = createRandom(seed);
  return Array.from({ length: count }, () => writeStory(random, set));
}

const practice = writeStories(1, "practice", 20_000);
const testing = writeStories(2, "test", 20_000);
const all = [...practice, ...testing];

// Answers worked out by hand, to make sure the checker itself can be trusted.
const HANDOVER = "Ann took the ball to the kitchen. Ann gave the ball to Bill. Bill went to the garden.";
const SOLVED_BY_HAND = [
  [HANDOVER, "Where is the ball?", "garden"],
  [HANDOVER, "Who has the ball?", "Bill"],
  [HANDOVER, "Where is Ann?", "kitchen"],
  ["Kim took the hat to the park. Kim gave the hat to Carl. Kim went to the office.", "Where is Carl?", "park"],
  ["Mia took the key to the park. Mia took the cup to the garage. Brian went to the office.", "Where is the key?", "garage"],
];

test("the checker agrees with answers worked out by hand", () => {
  for (const [text, question, answer] of SOLVED_BY_HAND) {
    assert.equal(findMistake(text), undefined);
    assert.equal(answerFromText(text, question), answer);
  }
});

test("the checker notices impossible stories", () => {
  assert.match(findMistake("Ann gave the ball to Bill.")!, /Nobody has taken the ball yet/);
  assert.match(findMistake("Ann took the ball to the park. Ann gave the ball to Bill. Ann gave the ball to Kim.")!, /Bill has the ball, so Ann can’t/);
  assert.match(findMistake("Bill went to the park. Ann took the ball to the garden. Ann gave the ball to Bill.")!, /Ann is in the garden, but Bill is in the park/);
  assert.match(findMistake("Ann took the ball to the park. Bill took the ball to the garden.")!, /Look at “Bill took the ball to the garden.” Ann already took the ball/);
  assert.match(findMistake("Ann went to the park. Ann went to the park.")!, /Ann is already in the park/);
});

test("the world tracks the plan's example", () => {
  const world = new World();
  world.apply({ action: "took", person: "Ann", thing: "ball", place: "kitchen" });
  world.apply({ action: "gave", person: "Ann", thing: "ball", receiver: "Bill" });
  assert.equal(world.placeOfThing("ball"), "kitchen");
  world.apply({ action: "went", person: "Bill", place: "garden" });
  assert.equal(world.placeOfThing("ball"), "garden");
  assert.equal(world.placeOf("Ann"), "kitchen");
});

test("a separate checker agrees with every generated story and answer", () => {
  for (const { text, question, answer } of all) {
    assert.equal(findMistake(text), undefined, text);
    assert.equal(answerFromText(text, question), answer, `${text} ${question}`);
  }
});

test("stories have 3 to 8 sentences, and all three questions are equally common", () => {
  for (const { text } of all) {
    const length = text.split(". ").length;
    assert.ok(length >= 3 && length <= 8, text);
  }
  for (const kind of QUESTION_KINDS) {
    const share = all.filter((story) => story.kind === kind).length / all.length;
    assert.ok(Math.abs(share - 1 / 3) < 0.02, `${kind}: ${share}`);
  }
});

test("no test story is ever used for practice", () => {
  const practiced = new Set(practice.map((story) => story.text));
  assert.ok(testing.every((story) => !practiced.has(story.text) && setOf(story.text) === "test"));
  assert.ok(practice.every((story) => setOf(story.text) === "practice"));
});

test("the same seed always writes the same stories", () => {
  assert.deepEqual(writeStories(7, "practice", 50), writeStories(7, "practice", 50));
  assert.notDeepEqual(writeStories(7, "practice", 50), writeStories(8, "practice", 50));
});

test("text survives the trip into numbers and back", () => {
  assert.equal(new Set(WORDS).size, WORDS.length);
  for (const { text, question, answer } of all) {
    const whole = `${text} ${question} ${answer} ${END}`;
    assert.equal(decode(encode(whole)), whole);
  }
  assert.throws(() => encode("Ann went to the moon."), /"moon" is not a word/);
});

test("no shortcut gets the hardest question right much more than half the time", () => {
  const hardest = testing.filter((story) => story.kind === "where is thing");
  for (const [name, shortcut] of Object.entries(SHORTCUTS)) {
    const result = score(shortcut, hardest);
    assert.ok(result < 0.6, `"${name}" scores ${result}`);
  }
});

test("the model folder stays under 1,000 lines and uses no libraries", () => {
  const folder = new URL("../model/", import.meta.url);
  const files = readdirSync(folder).map((name) => readFileSync(new URL(name, folder), "utf8"));
  assert.ok(files.join("").split("\n").length < 1000);
  for (const [, source] of files.join("").matchAll(/from "(.*?)"/g)) assert.match(source, /^(\.\/|node:)/);
});
