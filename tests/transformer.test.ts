import assert from "node:assert/strict";
import { test } from "node:test";
import { Grid } from "../model/grid.ts";
import { Learner } from "../model/learner.ts";
import { createRandom } from "../model/random.ts";
import { writeStory } from "../model/stories.ts";
import { Layer, LONGEST_TEXT, Transformer, USUAL_SHAPE } from "../model/transformer.ts";
import { encode, END, WORDS } from "../model/words.ts";
import { answer, chancesAfter, likeliest, rollDice, writeOn } from "../model/writer.ts";
import { averageSurprise, writeTexts } from "./guesser.ts";
import { canRecite, practiceSameTexts, wrongGuesses } from "./memorizing.ts";
import { attentionOfLastWord } from "./placefinder.ts";
import { biggestDisagreement } from "./slopes.ts";

const STORY = "Ann took the ball to the kitchen. Ann gave the ball to Bill. Bill went to the garden.";
const untrained = new Transformer(createRandom(1));

/** The biggest gap between two equally long lists of numbers. */
function biggestGap(a: Float64Array, b: Float64Array): number {
  assert.equal(a.length, b.length);
  return Math.max(...a.map((value, i) => Math.abs(value - b[i])));
}

test("the usual model has about 100,000 adjustable numbers", () => {
  const count = untrained.grids.reduce((total, grid) => total + grid.values.length, 0);
  assert.ok(count > 90_000 && count < 110_000, `${count}`);
});

test("the untrained model guesses at chance level", () => {
  const texts = writeTexts(createRandom(2), "test", 200);
  assert.ok(Math.abs(averageSurprise(untrained, texts) - Math.log(WORDS.length)) < 0.02);
  for (const chance of chancesAfter(untrained, encode(`${STORY} Where is the ball?`))) {
    assert.ok(chance > 0.5 / WORDS.length && chance < 2 / WORDS.length, `${chance}`);
  }
});

test("the slopes of a whole small transformer match what really happens after a nudge", () => {
  const random = createRandom(4);
  const model = new Transformer(random, { size: 4, layers: 2, heads: 2, detectors: 8, fades: [1, 0] });
  // The scores normally start close to 0, which makes most slopes tiny. Bigger ones make errors easy to see.
  model.toScores.values.set(Grid.random(random, 4, WORDS.length, 1).values);
  const text = encode(`${STORY} Where is the ball? garden ${END}`);
  const disagreement = biggestDisagreement({ inputs: model.grids, run: () => model.surpriseAt(text) });
  assert.ok(disagreement < 1e-7, `off by ${disagreement}`);
  for (const grid of model.grids) assert.ok(grid.slopes.some((slope) => Math.abs(slope) > 1e-4), "a grid can't learn");
});

test("no word can see the words after it", () => {
  const before = untrained.scoresFor(encode("Ann took the ball to the kitchen.")).values;
  const after = untrained.scoresFor(encode("Ann took the ball to the garden.")).values;
  const upToTheChange = 6 * WORDS.length;
  assert.equal(biggestGap(before.slice(0, upToTheChange), after.slice(0, upToTheChange)), 0);
  assert.ok(biggestGap(before.slice(upToTheChange), after.slice(upToTheChange)) > 1e-4);
});

test("attention can't tell the order of words until positions are added", () => {
  const model = new Transformer(createRandom(1), { size: 16, layers: 1, heads: 2, detectors: 16, fades: [0] });
  const gap = () => biggestGap(
    chancesAfter(model, encode("Ann gave the ball to Bill.")),
    chancesAfter(model, encode("Bill gave the ball to Ann.")),
  );
  assert.ok(gap() > 1e-5, `${gap()}`);
  model.positions.values.fill(0);
  assert.ok(gap() < 1e-12, `${gap()}`);
});

test("a head set by hand looks where it was told to", () => {
  const one = attentionOfLastWord("Ann went to the park. Where is Ann?");
  assert.ok(one.find(({ word }) => word === "park")!.share > 0.9);
  assert.ok(Math.abs(one.reduce((total, { share }) => total + share, 0) - 1) < 1e-9);
  const two = attentionOfLastWord("Ann went to the park. Ann went to the office. Where is Ann?");
  const [park, office] = ["park", "office"].map((place) => two.find(({ word }) => word === place)!.share);
  assert.ok(Math.abs(park - office) < 1e-9 && park > 0.45);
});

test("every whole story fits, and texts or shapes that don't fit are refused", () => {
  const longest = Math.max(...writeTexts(createRandom(5), "practice", 20_000).map((text) => text.length));
  assert.ok(longest <= LONGEST_TEXT, `${longest}`);
  assert.throws(() => untrained.scoresFor(Array(LONGEST_TEXT + 1).fill(1)), /at most 101 words/);
  assert.throws(() => new Layer(createRandom(1), { ...USUAL_SHAPE, heads: 5 }), /5 heads can't share 64 numbers/);
});

test("words are picked by their chances", () => {
  const chances = new Float64Array([0.1, 0.6, 0.3]);
  assert.equal(likeliest(chances), 1);
  const roll = rollDice(createRandom(6));
  const counts = [0, 0, 0];
  for (let i = 0; i < 10_000; i++) counts[roll(chances)]++;
  counts.forEach((count, i) => assert.ok(Math.abs(count / 10_000 - chances[i]) < 0.02, `${counts}`));
});

test("writing keeps the start, stops in time, and is repeatable", () => {
  const write = (seed: number) => writeOn(untrained, "Ann went to", rollDice(createRandom(seed)));
  for (let seed = 1; seed <= 5; seed++) {
    const text = write(seed);
    assert.ok(text.startsWith("Ann went to "));
    assert.ok(text.endsWith(END) || encode(text).length === LONGEST_TEXT);
    assert.equal(text.split(END).length - 1, text.endsWith(END) ? 1 : 0);
  }
  assert.equal(write(1), write(1));
  assert.notEqual(write(1), write(2));
});

test("the model can memorize ten stories perfectly", () => {
  const random = createRandom(1);
  const model = new Transformer(random);
  const stories = Array.from({ length: 10 }, () => writeStory(random, "practice"));
  const texts = stories.map((story) => encode(`${story.text} ${story.question} ${story.answer} ${END}`));
  practiceSameTexts(model, new Learner(model.grids), texts, 100);
  assert.deepEqual(wrongGuesses(model, texts), []);
  for (const text of texts) assert.ok(canRecite(model, text, texts));
  for (const story of stories) assert.equal(answer(model, story.text, story.question), story.answer);
});
