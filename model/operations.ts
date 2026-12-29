// Everything our model can do with grids. Each operation has two halves. The first calculates a result.
// The second, the function given to the new Grid, runs later and works backward: it takes the slopes
// of the result and adds each source's share of them to that source.

import { Grid } from "./grid.ts";

/** Adds two grids, number by number. If 'b' has only one row, that row is added to every row of 'a'. */
export function add(a: Grid, b: Grid): Grid {
  check(a.columns === b.columns && (b.rows === a.rows || b.rows === 1), "add", a, b);
  const size = b.values.length;
  const result = new Grid(a.rows, a.columns, [a, b], () => {
    for (let i = 0; i < result.slopes.length; i++) {
      a.slopes[i] += result.slopes[i];
      b.slopes[i % size] += result.slopes[i];
    }
  });
  for (let i = 0; i < result.values.length; i++) result.values[i] = a.values[i] + b.values[i % size];
  return result;
}

/** Multiplies every number by the same amount. */
export function scale(a: Grid, amount: number): Grid {
  const result = new Grid(a.rows, a.columns, [a], () => {
    for (let i = 0; i < a.slopes.length; i++) a.slopes[i] += result.slopes[i] * amount;
  });
  for (let i = 0; i < a.values.length; i++) result.values[i] = a.values[i] * amount;
  return result;
}

/**
 * Matrix multiplication, where most of the work happens. Each row of the result is a blend of the rows
 * of 'b', and the matching row of 'a' is the recipe: it says how much of each row of 'b' to use.
 */
export function multiply(a: Grid, b: Grid): Grid {
  check(a.columns === b.rows, "multiply", a, b);
  const width = b.columns;
  const result = new Grid(a.rows, width, [a, b], () => {
    for (let row = 0; row < a.rows; row++) {
      for (let k = 0; k < b.rows; k++) {
        const amount = a.values[row * b.rows + k];
        let slope = 0;
        for (let column = 0; column < width; column++) {
          const resultSlope = result.slopes[row * width + column];
          slope += resultSlope * b.values[k * width + column];
          b.slopes[k * width + column] += resultSlope * amount;
        }
        a.slopes[row * b.rows + k] += slope;
      }
    }
  });
  for (let row = 0; row < a.rows; row++) {
    for (let k = 0; k < b.rows; k++) {
      const amount = a.values[row * b.rows + k];
      if (amount === 0) continue; // Adding nothing takes time too. After relu, about half the numbers are 0.
      for (let column = 0; column < width; column++) {
        result.values[row * width + column] += amount * b.values[k * width + column];
      }
    }
  }
  return result;
}

/** Turns a grid on its side, so that rows become columns. */
export function transpose(a: Grid): Grid {
  const result = new Grid(a.columns, a.rows, [a], () => {
    eachCell(a, (row, column, i) => (a.slopes[i] += result.slopes[column * a.rows + row]));
  });
  eachCell(a, (row, column, i) => (result.values[column * a.rows + row] = a.values[i]));
  return result;
}

/** Places grids next to each other to make one wider grid. */
export function joinColumns(grids: Grid[]): Grid {
  check(grids.every((grid) => grid.rows === grids[0].rows), "join", ...grids);
  const width = grids.reduce((total, grid) => total + grid.columns, 0);
  const eachCopy = (copy: (grid: Grid, from: number, to: number) => void) => {
    let start = 0;
    for (const grid of grids) {
      eachCell(grid, (row, column, i) => copy(grid, i, row * width + start + column));
      start += grid.columns;
    }
  };
  const result = new Grid(grids[0].rows, width, grids, () => {
    eachCopy((grid, from, to) => (grid.slopes[from] += result.slopes[to]));
  });
  eachCopy((grid, from, to) => (result.values[to] = grid.values[from]));
  return result;
}

/** Copies the chosen rows out of a table. This is how a word's number becomes that word's row of numbers. */
export function lookUp(table: Grid, rowNumbers: readonly number[]): Grid {
  const width = table.columns;
  const result = new Grid(rowNumbers.length, width, [table], () => {
    eachCell(result, (row, column, i) => (table.slopes[rowNumbers[row] * width + column] += result.slopes[i]));
  });
  eachCell(result, (row, column, i) => (result.values[i] = table.values[rowNumbers[row] * width + column]));
  return result;
}

/** Replaces negative numbers with 0. Without a bend like this, many layers could do no more than one. */
export function relu(a: Grid): Grid {
  const result = new Grid(a.rows, a.columns, [a], () => {
    for (let i = 0; i < a.slopes.length; i++) if (a.values[i] > 0) a.slopes[i] += result.slopes[i];
  });
  for (let i = 0; i < a.values.length; i++) result.values[i] = Math.max(0, a.values[i]);
  return result;
}

/** Shifts and stretches each row to have average 0 and typical size 1, so numbers never grow out of control. */
export function normalize(a: Grid): Grid {
  const width = a.columns;
  const spreads = new Float64Array(a.rows);
  const result = new Grid(a.rows, width, [a], () => {
    for (let row = 0; row < a.rows; row++) {
      const values = rowOf(result, row);
      const slopes = rowOf(result, row, "slopes");
      const average = sum(slopes) / width;
      const stretch = sum(slopes.map((slope, i) => slope * values[i])) / width;
      for (let i = 0; i < width; i++) {
        a.slopes[row * width + i] += (slopes[i] - average - stretch * values[i]) / spreads[row];
      }
    }
  });
  for (let row = 0; row < a.rows; row++) {
    const values = rowOf(a, row);
    const average = sum(values) / width;
    // The tiny extra amount avoids dividing by zero when a row's numbers are all the same.
    spreads[row] = Math.sqrt(sum(values.map((value) => (value - average) ** 2)) / width + 1e-8);
    for (let i = 0; i < width; i++) result.values[row * width + i] = (values[i] - average) / spreads[row];
  }
  return result;
}

/**
 * Row 1 is for word 1, row 2 for word 2, and so on. This stops each word from using the words after it.
 * It can also make older words fade: a word loses `fade` points for every step back to it.
 */
export function hideFuture(scores: Grid, fade = 0): Grid {
  const result = new Grid(scores.rows, scores.columns, [scores], () => {
    eachCell(scores, (row, column, i) => { if (column <= row) scores.slopes[i] += result.slopes[i]; });
  });
  // A score of minus infinity becomes a chance of exactly 0 in softmax.
  eachCell(scores, (row, column, i) => {
    result.values[i] = column <= row ? scores.values[i] - fade * (row - column) : -Infinity;
  });
  return result;
}

/** Turns each row of scores into chances that add up to 1. Higher scores get much higher chances. */
export function softmax(scores: Grid): Grid {
  const width = scores.columns;
  const result = new Grid(scores.rows, width, [scores], () => {
    for (let row = 0; row < scores.rows; row++) {
      const chances = rowOf(result, row);
      const slopes = rowOf(result, row, "slopes");
      // Raising one score takes chance away from all the others, so what matters is being above average.
      let average = 0;
      for (let i = 0; i < width; i++) average += slopes[i] * chances[i];
      for (let i = 0; i < width; i++) scores.slopes[row * width + i] += chances[i] * (slopes[i] - average);
    }
  });
  for (let row = 0; row < scores.rows; row++) result.values.set(distribution(rowOf(scores, row)).chances, row * width);
  return result;
}

/**
 * The mistake we want to shrink: how surprised the model is by the right answers, averaged over all rows.
 * It is 0 if every right answer was given a chance of 1, and it grows as those chances get smaller.
 * If some answers matter more, give each its importance, and it counts that many times in the average.
 */
export function surprise(scores: Grid, answers: readonly number[], importance = answers.map(() => 1)): Grid {
  if (answers.length !== scores.rows) throw new Error("Each row of scores needs exactly one right answer.");
  const totalImportance = importance.reduce((a, b) => a + b);
  const rows = answers.map((_, row) => distribution(rowOf(scores, row)));
  const result = new Grid(1, 1, [scores], () => {
    // The slope is simply the chance we gave, minus the chance we should have given: 1 if right, 0 if wrong.
    eachCell(scores, (row, column, i) => {
      const ideal = column === answers[row] ? 1 : 0;
      scores.slopes[i] += result.slopes[0] * (rows[row].chances[column] - ideal) * (importance[row] / totalImportance);
    });
  });
  for (const [row, answer] of answers.entries()) {
    // Compute -log(chance) from the scores, before a tiny chance can round to zero.
    const { highest, total } = rows[row];
    const mistake = highest - rowOf(scores, row)[answer] + Math.log(total);
    result.values[0] += mistake * (importance[row] / totalImportance);
  }
  return result;
}

function distribution(scores: Float64Array) {
  let highest = -Infinity;
  for (const score of scores) highest = Math.max(highest, score);
  const chances = new Float64Array(scores.length);
  // Subtracting the highest score keeps the powers from overflowing.
  for (let i = 0; i < scores.length; i++) chances[i] = scores[i] === -Infinity ? 0 : Math.exp(scores[i] - highest);
  const total = sum(chances);
  for (let i = 0; i < chances.length; i++) chances[i] /= total;
  return { chances, highest, total };
}

function rowOf(grid: Grid, row: number, kind: "values" | "slopes" = "values"): Float64Array {
  return grid[kind].subarray(row * grid.columns, (row + 1) * grid.columns);
}

function sum(numbers: Float64Array): number {
  let total = 0;
  for (const number of numbers) total += number;
  return total;
}

/** Visits every cell of a grid. The last number, i, is the cell's position in the grid's list of values. */
function eachCell(grid: Grid, visit: (row: number, column: number, i: number) => void): void {
  let i = 0;
  for (let row = 0; row < grid.rows; row++) {
    for (let column = 0; column < grid.columns; column++) visit(row, column, i++);
  }
}

function check(fits: boolean, action: string, ...grids: Grid[]): void {
  const sizes = grids.map((grid) => `${grid.rows} by ${grid.columns}`).join(" and ");
  if (!fits) throw new Error(`Can't ${action} grids of these sizes: ${sizes}.`);
}
