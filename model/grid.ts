// Grids of numbers that remember how they were calculated. After a calculation ends in one number
// that says how big the mistake was, we can work backward to see how every earlier number affected it.

import type { Random } from "./random.ts";

export class Grid {
  readonly rows: number;
  readonly columns: number;
  /** The numbers, stored one row after another. */
  readonly values: Float64Array;
  /** For each value: how fast the mistake grows if we raise that value a tiny bit. Negative means it shrinks. */
  readonly slopes: Float64Array;
  /** The grids this one was calculated from. */
  private readonly sources: Grid[];
  /** Uses the slopes of this grid to work out its share of the slopes of its sources. */
  private readonly passBack: () => void;

  constructor(rows: number, columns: number, sources: Grid[] = [], passBack = () => {}) {
    this.rows = rows;
    this.columns = columns;
    this.values = new Float64Array(rows * columns);
    this.slopes = new Float64Array(rows * columns);
    this.sources = sources;
    this.passBack = passBack;
  }

  /** A grid of small random numbers between -size and size. This is how a model starts out, knowing nothing. */
  static random(random: Random, rows: number, columns: number, size: number): Grid {
    const grid = new Grid(rows, columns);
    for (let i = 0; i < grid.values.length; i++) grid.values[i] = (random() * 2 - 1) * size;
    return grid;
  }

  /**
   * Works backward from this number, the mistake, to fill in the slopes of everything that led to it.
   * Slopes add up over several mistakes, until a Learner uses them. Call this once for each mistake.
   */
  findSlopes(): void {
    if (this.values.length !== 1) throw new Error("Only a single number can be the mistake.");
    this.slopes[0] = 1; // Raising the mistake by some amount raises the mistake by that same amount.
    // A grid's slopes are complete only after everything calculated from it has passed its share back.
    for (const grid of this.history().reverse()) grid.passBack();
  }

  /** Every grid that led to this one, in an order where sources always come before their results. */
  private history(): Grid[] {
    const visited = new Set<Grid>();
    const ordered: Grid[] = [];
    const visit = (grid: Grid) => {
      if (visited.has(grid)) return;
      visited.add(grid);
      grid.sources.forEach(visit);
      ordered.push(grid);
    };
    visit(this);
    return ordered;
  }
}
