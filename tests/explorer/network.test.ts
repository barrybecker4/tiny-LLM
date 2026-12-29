import assert from "node:assert/strict";
import { test } from "node:test";
import { flowInto, flowOutOf, linesInto, passedAlong, rowOf, watch, type Unit } from "../../explorer/activity.ts";
import { createRandom } from "../../model/random.ts";
import { record } from "../../model/recorder.ts";
import { Transformer } from "../../model/transformer.ts";
import { encode, WORDS } from "../../model/words.ts";

const model = new Transformer(createRandom(3));
// An untrained model starts with tiny scores. Bigger ones make mistakes easier to see.
model.toScores.values.forEach((value, i, all) => (all[i] = value * 100));
const words = encode("Ann took the ball to the kitchen. Ann gave the ball to Bill. Where is the ball?");
const activity = watch(model, words);
const { layers, heads, detectors, size } = model.shape;

function assertClose(actual: Float64Array, expected: Float64Array): void {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-9, `${value} should be ${expected[i]}`));
}

const unitsOf = (kind: Unit["kind"], layer: number, count: number): Unit[] =>
  Array.from({ length: count }, (_, index) => ({ kind, layer, index }));
const sum = (numbers: Float64Array) => numbers.reduce((total, number) => total + number, 0);

test("the network page shows exactly what the model calculates", () => {
  model.stages(words).forEach((stage, i) => assertClose(activity.rows[i * 2].values, stage.values));
  assertClose(activity.scores.values, model.scoresFor(words).values);
  const { guesses, attention } = record(model, words);
  guesses.forEach((guess, i) => assertClose(activity.peeks[i].values, guess.values));
  attention.forEach((layer, l) => layer.forEach((head, h) => assertClose(activity.layers[l].attention[h].values, head.values)));
});

test("a word's row is its start plus everything that the heads and detectors add", () => {
  for (const at of words.keys()) {
    const row = rowOf(activity.meaning, at).map((value, i) => value + rowOf(activity.position, at)[i]);
    assertClose(row, rowOf(activity.rows[0], at));
    for (let layer = 0; layer < layers; layer++) {
      for (const [step, units] of [unitsOf("head", layer, heads), unitsOf("detector", layer, detectors)].entries()) {
        for (const unit of units) flowOutOf(activity, at, unit).forEach((amount, i) => (row[i] += amount));
        assertClose(row, rowOf(activity.rows[layer * 2 + 1 + step], at));
      }
    }
  }
});

test("what a head adds to a word is what all the words together pass along to it", () => {
  for (const at of [0, 9, words.length - 1]) {
    for (const unit of unitsOf("head", 1, heads)) {
      const passed = passedAlong(activity, at, unit);
      const total = Float64Array.from({ length: size }, (_, i) => sum(words.reduce((all, _, j) => all.with(j, rowOf(passed, j)[i]), new Float64Array(words.length))));
      assertClose(total, flowOutOf(activity, at, unit));
      assert.ok(rowOf(passed, at + 1).every((number) => number === 0)); // Later words can't pass anything along.
    }
  }
});

test("a line into a detector is a number from the story times a weight that is the same for every story", () => {
  const other = watch(model, encode("Kim went to the park. Where is Kim?"));
  const unit: Unit = { kind: "detector", layer: 1, index: 5 };
  const [here, there] = [linesInto(activity, 9, unit), linesInto(other, 4, unit)];
  for (const lines of [here, there]) {
    assert.equal(lines.length, size);
    lines.forEach(({ value, weight, amount }, i) => {
      assert.equal(amount, value * weight);
      assert.ok(i === 0 || Math.abs(amount) <= Math.abs(lines[i - 1].amount));
    });
  }
  const weightsOf = (lines: typeof here) => lines.toSorted((a, b) => a.index - b.index).map(({ weight }) => weight);
  assert.deepEqual(weightsOf(here), weightsOf(there));
  assert.notDeepEqual(here.map(({ amount }) => amount), there.map(({ amount }) => amount));
});

test("what flows into a detector decides if it fires, and what flows into a next word is its score", () => {
  for (const at of words.keys()) {
    for (let layer = 0; layer < layers; layer++) {
      const firing = unitsOf("detector", layer, detectors)
        .map((unit) => Math.max(0, sum(flowInto(activity, at, unit)) + model.layers[layer].eagerness.values[unit.index]));
      assertClose(Float64Array.from(firing), rowOf(activity.layers[layer].firing, at));
    }
    const scores = unitsOf("word", layers, WORDS.length).map((unit) => sum(flowInto(activity, at, unit)));
    assertClose(Float64Array.from(scores), rowOf(activity.scores, at));
    assert.equal(flowInto(activity, at, { kind: "head", layer: 0, index: 0 }).length, size);
  }
});
