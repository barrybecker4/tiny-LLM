import assert from "node:assert/strict";
import { test } from "node:test";
import { Grid } from "../../model/grid.ts";
import { Learner } from "../../model/learner.ts";
import * as operations from "../../model/operations.ts";
import { createRandom } from "../../model/random.ts";
import { WORDS } from "../../model/words.ts";
import { averageSurprise, Guesser, lowestPossibleSurprise, writeTexts } from "../../support/guesser.ts";
import { biggestDisagreement, CHAIN, CHECKS } from "../../support/slopes.ts";

const { add, hideFuture, lookUp, multiply, normalize, scale, softmax, surprise } = operations;

/** Makes a grid from rows written out by hand. */
function gridOf(...rows: number[][]): Grid {
  const grid = new Grid(rows.length, rows[0].length);
  grid.values.set(rows.flat());
  return grid;
}

function assertClose(actual: Iterable<number>, expected: number[]): void {
  const numbers = [...actual];
  assert.equal(numbers.length, expected.length);
  numbers.forEach((number, i) => assert.ok(Math.abs(number - expected[i]) < 1e-6, `${numbers} is not ${expected}`));
}

test("every operation has a slope check", () => {
  assert.deepEqual(Object.keys(CHECKS).sort(), Object.keys(operations).sort());
});

for (const [name, checks] of Object.entries(CHECKS)) {
  test(`${name}: predicted slopes match what really happens after a nudge`, () => {
    for (const check of checks) assert.ok(biggestDisagreement(check) < 1e-7, `off by ${biggestDisagreement(check)}`);
  });
}

test("slopes are still right when many operations are chained and grids are reused", () => {
  assert.ok(biggestDisagreement(CHAIN) < 1e-7, `off by ${biggestDisagreement(CHAIN)}`);
});

test("two mistakes sharing an intermediate grid each contribute their slopes once", () => {
  const input = gridOf([1]);
  const doubled = scale(input, 2);
  scale(doubled, 3).findSlopes();
  assert.equal(input.slopes[0], 6);
  scale(doubled, 4).findSlopes();
  assert.equal(input.slopes[0], 6 + 8);
});

test("a NaN slope cannot be hidden by a correct slope that follows it", () => {
  const input = gridOf([1, 2]);
  const run = () => {
    const result = new Grid(1, 2, [input], () => input.slopes.set([NaN, result.slopes[1]]));
    result.values.set(input.values);
    return result;
  };
  assert.ok(!Number.isFinite(biggestDisagreement({ inputs: [input], run })));
});

test("surprise and its slopes stay finite even when the right chance rounds to zero", () => {
  const scores = gridOf([1000, 0], [1000, 1000]);
  const loss = surprise(scores, [1, 0], [3, 1]);
  assertClose(loss.values, [(3000 + Math.log(2)) / 4]);
  loss.findSlopes();
  assertClose(scores.slopes, [0.75, -0.75, -0.125, 0.125]);
});

test("the slope check notices an operation with wrong slopes", () => {
  const a = gridOf([1, 2]);
  const wrongDouble = () => {
    const result = new Grid(1, 2, [a], () => result.slopes.forEach((slope, i) => (a.slopes[i] += slope * 3)));
    result.values.set(a.values.map((value) => value * 2));
    return result;
  };
  assert.ok(biggestDisagreement({ inputs: [a], run: wrongDouble }) > 0.1);
});

test("operations give the results worked out by hand", () => {
  assertClose(add(gridOf([1, 2], [3, 4]), gridOf([10, 20])).values, [11, 22, 13, 24]);
  assertClose(multiply(gridOf([1, 2], [0, 1]), gridOf([3, 4], [5, 6])).values, [13, 16, 5, 6]);
  assertClose(operations.transpose(gridOf([1, 2, 3], [4, 5, 6])).values, [1, 4, 2, 5, 3, 6]);
  assertClose(operations.joinColumns([gridOf([1], [2]), gridOf([3, 4], [5, 6])]).values, [1, 3, 4, 2, 5, 6]);
  assertClose(lookUp(gridOf([1, 2], [3, 4], [5, 6]), [2, 0]).values, [5, 6, 1, 2]);
  assertClose(operations.relu(gridOf([-1, 0, 2])).values, [0, 0, 2]);
  assertClose(normalize(gridOf([1, 3], [5, 5])).values, [-1, 1, 0, 0]);
  assertClose(softmax(gridOf([0, Math.log(3)], [1000, 1000])).values, [0.25, 0.75, 0.5, 0.5]);
  assertClose(softmax(hideFuture(gridOf([1, 9], [2, 2]))).values, [1, 0, 0.5, 0.5]);
  assertClose(softmax(hideFuture(gridOf([9, 9], [2, 2]), Math.log(3))).values, [1, 0, 0.25, 0.75]);
  assertClose(surprise(gridOf([0, 0, 0, 0]), [2]).values, [Math.log(4)]);
  // The first answer has a chance of 1/2 and the second 1/4. Counting the second three times moves the average.
  const scores = gridOf([0, 0], [0, Math.log(3)]);
  assertClose(surprise(scores, [0, 0]).values, [Math.log(8) / 2]);
  assertClose(surprise(scores, [0, 0], [1, 3]).values, [(Math.log(2) + 3 * Math.log(4)) / 4]);
});

test("grids of the wrong size are refused", () => {
  assert.throws(() => multiply(new Grid(2, 3), new Grid(2, 3)), /Can't multiply grids of these sizes: 2 by 3 and 2 by 3/);
  assert.throws(() => add(new Grid(2, 3), new Grid(3, 3)), /Can't add/);
  assert.throws(() => surprise(new Grid(2, 3), [1]), /exactly one right answer/);
  assert.throws(() => new Grid(2, 1).findSlopes(), /single number/);
});

test("the learner finds the lowest point of a simple valley", () => {
  const x = gridOf([5]);
  const learner = new Learner([x]);
  for (let step = 0; step < 2000; step++) {
    const distance = add(x, gridOf([-3])); // The mistake is (x - 3) squared, which is smallest when x is 3.
    multiply(distance, distance).findSlopes();
    learner.nudge(0.01);
  }
  assertClose(x.values, [3]);
});

test("a simple next-word guesser learns almost everything it can from one word", () => {
  const random = createRandom(1);
  const guesser = new Guesser(random);
  const testing = writeTexts(random, "test", 1000);
  assert.ok(Math.abs(averageSurprise(guesser, testing) - Math.log(WORDS.length)) < 0.01, "should start by guessing evenly");

  for (const text of writeTexts(random, "practice", 5000)) guesser.practice(text, 0.02);
  const lowest = lowestPossibleSurprise(testing);
  const learned = averageSurprise(guesser, testing);
  assert.ok(learned > lowest && learned < lowest + 0.03, `learned ${learned}, lowest possible ${lowest}`);
  assert.ok(guesser.guessesAfter("went")[0].word === "to" && guesser.guessesAfter("went")[0].chance > 0.98);
});
