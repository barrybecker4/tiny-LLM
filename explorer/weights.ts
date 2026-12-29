// Draws the weights of one part of the network. These are the numbers that training adjusted. They don't depend on the story.

import type { Grid } from "../model/grid.ts";
import { paint, shape } from "./diagram.ts";
import { explainOnHover, make } from "./page.ts";

const CELL = 6;
const BAR = 30;

/** A map with a small square for every weight. `across` says which way the 64 numbers of a word's row run in the grid. */
export function weightMap(title: string, grid: Grid, across: "rows" | "columns"): HTMLElement {
  const [wide, high] = across === "rows" ? [grid.rows, grid.columns] : [grid.columns, grid.rows];
  const weight = (x: number, y: number) => grid.values[across === "rows" ? x * grid.columns + y : y * grid.columns + x];
  const full = Math.max(...grid.values.map(Math.abs));
  const squares = Array.from({ length: wide * high }, (_, i) => {
    const [x, y] = [i % wide, Math.floor(i / wide)];
    const square = shape("rect", { x: x * CELL, y: y * CELL, width: CELL - 0.6, height: CELL - 0.6, class: "cell" });
    paint(square, weight(x, y), full);
    return square;
  });
  return figure(title, wide, high * CELL, squares, (x, y) => weight(x, Math.max(0, Math.min(high - 1, Math.floor(y / CELL)))));
}

/** One bar for every weight: up if it is above 0, down if it is below. */
export function weightBars(title: string, weights: Float64Array): HTMLElement {
  const full = Math.max(...weights.map(Math.abs));
  const bars = [...weights].map((weight, x) => {
    const height = (Math.abs(weight) / full) * BAR;
    const [y, sign] = weight > 0 ? [BAR - height, "plus"] : [BAR, "minus"];
    return shape("rect", { x: x * CELL, y, width: CELL - 1.5, height, class: sign });
  });
  const zero = shape("line", { x1: 0, x2: weights.length * CELL, y1: BAR, y2: BAR, class: "zero" });
  return figure(title, weights.length, BAR * 2, [...bars, zero], (x) => weights[x]);
}

/** A row of 64 numbers from the current story, in the same colors as in the network. */
export function numberRow(title: string, numbers: Float64Array, full = Math.max(...numbers.map(Math.abs))): HTMLElement {
  const squares = [...numbers].map((number, x) => {
    const square = shape("rect", { x: x * CELL, y: 0, width: CELL - 0.6, height: CELL * 2, class: "cell" });
    paint(square, number, full);
    return square;
  });
  return figure(title, numbers.length, CELL * 2, squares, (x) => numbers[x], "");
}

export function signed(value: number, digits = 2): string {
  const text = Math.abs(value).toFixed(digits);
  return value < 0 && Number(text) !== 0 ? `−${text}` : text;
}

/** `weightAt` gets the column under the mouse, and how far down it is. */
function figure(
  title: string, columns: number, height: number, marks: SVGElement[], weightAt: (x: number, y: number) => number, what = "weight ",
): HTMLElement {
  const width = columns * CELL;
  const drawing = shape("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": title }, ...marks);
  explainOnHover(drawing, (event) => {
    const box = drawing.getBoundingClientRect();
    const x = Math.max(0, Math.min(columns - 1, Math.floor(((event.clientX - box.left) / box.width) * columns)));
    return `Number ${x + 1}: ${what}${signed(weightAt(x, ((event.clientY - box.top) / box.height) * height))}`;
  });
  return make("figure", "weights", make("figcaption", "", title), drawing);
}
