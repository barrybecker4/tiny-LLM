// Snapshots: a whole model packed into plain text, so that it can be saved, sent, and opened again later.

import { createRandom } from "./random.ts";
import { Transformer, type Shape } from "./transformer.ts";

export interface Snapshot {
  /** How many practice stories the model had read when we took this. */
  practiced: number;
  shape: Shape;
  /** Every adjustable number, written in base64, a common way to store numbers as letters. */
  numbers: string;
}

/** Copies every adjustable number of a model into one long list, or every slope. */
export function unload(model: Transformer, kind: "values" | "slopes" = "values"): Float64Array {
  const all = new Float64Array(model.grids.reduce((total, grid) => total + grid.values.length, 0));
  let start = 0;
  for (const grid of model.grids) {
    all.set(grid[kind], start);
    start += grid.values.length;
  }
  return all;
}

/** Puts a long list of numbers back where unload found them. */
export function load(model: Transformer, all: Float64Array, kind: "values" | "slopes" = "values"): void {
  let start = 0;
  for (const grid of model.grids) grid[kind].set(all.subarray(start, (start += grid.values.length)));
}

/** Packs a model. Each number is kept to about 7 digits, which halves the size and changes no answers. */
export function takeSnapshot(model: Transformer, practiced: number): Snapshot {
  const bytes = new Uint8Array(new Float32Array(unload(model)).buffer);
  let letters = "";
  for (const byte of bytes) letters += String.fromCharCode(byte);
  return { practiced, shape: model.shape, numbers: btoa(letters) };
}

/** Builds a working model from a snapshot. */
export function openSnapshot({ shape, numbers }: Snapshot): Transformer {
  const bytes = Uint8Array.from(atob(numbers), (letter) => letter.charCodeAt(0));
  const model = new Transformer(createRandom(0), shape);
  load(model, new Float64Array(new Float32Array(bytes.buffer)));
  return model;
}
