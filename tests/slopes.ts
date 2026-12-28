// Checks slopes the slow, obvious way: nudge one number, run the whole calculation again, and see how
// much the result really changed. The learning engine predicts the same thing without rerunning anything.

import { Grid } from "../model/grid.ts";
import {
  add, hideFuture, joinColumns, lookUp, multiply, normalize, relu, scale, softmax, surprise, transpose,
} from "../model/operations.ts";
import { createRandom } from "../model/random.ts";

/** A calculation to check: the grids that go in, and how to get a result from them. */
export interface Calculation {
  inputs: Grid[];
  run: () => Grid;
}

const NUDGE = 1e-5;

/** The biggest difference between a predicted slope and a measured one, over every number in the inputs. */
export function biggestDisagreement({ inputs, run }: Calculation): number {
  // The engine works backward from a single number, so we boil the result down to one. Each row and column
  // gets a different importance, so errors can't cancel out, and none is near 0, so errors can't hide.
  const mistake = () => {
    const result = run();
    if (result.values.length === 1) return result;
    const random = createRandom(99);
    const across = new Grid(result.columns, 1);
    const down = new Grid(1, result.rows);
    for (const { values } of [across, down]) values.forEach((_, i) => (values[i] = 1 + random()));
    return multiply(down, multiply(result, across));
  };
  for (const input of inputs) input.slopes.fill(0);
  mistake().findSlopes();

  let biggest = 0;
  for (const { values, slopes } of inputs) {
    for (let i = 0; i < values.length; i++) {
      const original = values[i];
      values[i] = original + NUDGE;
      const above = mistake().values[0];
      values[i] = original - NUDGE;
      const below = mistake().values[0];
      values[i] = original;
      const measured = (above - below) / (2 * NUDGE);
      const difference = Math.abs(slopes[i] - measured);
      if (!(difference <= biggest)) biggest = difference; // Written this way so that NaN counts as a failure.
    }
  }
  return biggest;
}

const random = createRandom(3);
const grid = (rows: number, columns: number) => Grid.random(random, rows, columns, 2);
const using = (inputs: Grid[], run: (...inputs: Grid[]) => Grid): Calculation => ({ inputs, run: () => run(...inputs) });

/** At least one check for every operation, by name. */
export const CHECKS: Record<string, Calculation[]> = {
  add: [using([grid(3, 4), grid(3, 4)], add), using([grid(3, 4), grid(1, 4)], add)],
  scale: [using([grid(3, 4)], (a) => scale(a, -1.7))],
  multiply: [using([grid(3, 4), grid(4, 5)], multiply)],
  transpose: [using([grid(3, 4)], transpose)],
  joinColumns: [using([grid(3, 4), grid(3, 1), grid(3, 2)], (...grids) => joinColumns(grids))],
  lookUp: [using([grid(5, 4)], (table) => lookUp(table, [2, 0, 2, 4]))], // Row 2 is used twice.
  relu: [using([grid(3, 4)], relu)],
  normalize: [using([grid(3, 4)], normalize)],
  hideFuture: [ // On its own, it gives infinities.
    using([grid(4, 4)], (a) => softmax(hideFuture(a))),
    using([grid(4, 4)], (a) => softmax(hideFuture(a, 0.5))),
  ],
  softmax: [using([grid(3, 4)], softmax)],
  surprise: [
    using([grid(3, 4)], (scores) => surprise(scores, [1, 3, 0])),
    using([grid(3, 4)], (scores) => surprise(scores, [1, 3, 0], [1, 20, 5])),
  ],
};

/** Many operations chained together, with some grids used more than once, much as the real model will do. */
export const CHAIN = using([grid(6, 4), grid(4, 4), grid(8, 6), grid(1, 6)], (table, mix, out, extra) => {
  const words = lookUp(table, [3, 1, 3, 0, 5]);
  const attention = softmax(hideFuture(scale(multiply(multiply(words, mix), transpose(words)), 0.5)));
  const blended = normalize(add(words, multiply(attention, words)));
  const scores = add(multiply(relu(joinColumns([blended, words])), out), extra);
  return surprise(scores, [1, 3, 0, 5, 2]);
});
