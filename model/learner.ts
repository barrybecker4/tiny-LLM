// Learning: nudge every number in the direction that shrinks the mistake, then repeat.

import type { Grid } from "./grid.ts";

/**
 * Nudges the numbers in some grids. The simplest rule would be: value -= stepSize * slope.
 * We use a popular improvement called Adam, which keeps two running averages for every number:
 *  - its recent slope, so that one odd example can't throw it off course;
 *  - its recent slope squared, to judge how big its slopes usually are. Dividing by that usual size
 *    lets numbers with tiny slopes learn about as fast as numbers with huge ones.
 */
export class Learner {
  private steps = 0;
  private readonly memories: { grid: Grid; slope: Float64Array; square: Float64Array }[];

  constructor(grids: Grid[]) {
    this.memories = grids.map((grid) => ({
      grid,
      slope: new Float64Array(grid.values.length),
      square: new Float64Array(grid.values.length),
    }));
  }

  /** Moves every number a little, by roughly stepSize, then clears the slopes ready for the next mistake. */
  nudge(stepSize: number): void {
    this.steps++;
    // The averages start at 0, which makes them too small at first. Dividing by these corrects for that.
    const slopeStart = 1 - 0.9 ** this.steps;
    const squareStart = 1 - 0.999 ** this.steps;
    for (const { grid, slope, square } of this.memories) {
      for (let i = 0; i < grid.values.length; i++) {
        slope[i] = 0.9 * slope[i] + 0.1 * grid.slopes[i];
        square[i] = 0.999 * square[i] + 0.001 * grid.slopes[i] ** 2;
        const usualSize = Math.sqrt(square[i] / squareStart) + 1e-8;
        grid.values[i] -= (stepSize * (slope[i] / slopeStart)) / usualSize;
      }
      grid.slopes.fill(0);
    }
  }
}
