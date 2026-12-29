// Everything that happens inside the model while it reads a text, down to the single detector and connection.
// This repeats the model's own steps, but keeps every result along the way. It doesn't draw anything.

import { Grid } from "../model/grid.ts";
import { add, joinColumns, lookUp, multiply, normalize, relu, softmax } from "../model/operations.ts";
import type { Transformer } from "../model/transformer.ts";

/** In every grid here, each row is for one word of the text. */
export interface LayerActivity {
  /** The numbers the heads work with, and later the detectors. Both get a copy that is stretched to a typical size. */
  headsRead: Grid;
  detectorsRead: Grid;
  /** For each head: where the words look, and what the head adds to their rows. */
  attention: Grid[];
  added: Grid[];
  /** How strongly each detector fires. 0 means it is silent. */
  firing: Grid;
}

export interface Activity {
  model: Transformer;
  words: readonly number[];
  /** What the row of each word starts from: which word it is, and where it stands. */
  meaning: Grid;
  position: Grid;
  /** The rows at every moment: at the start, then after the heads and after the detectors of each layer. */
  rows: Grid[];
  layers: LayerActivity[];
  scoresRead: Grid;
  scores: Grid;
  /** The chance of every next word if the model stopped before the first layer, or after each one. */
  peeks: Grid[];
}

/** A part that numbers flow through: a head, a detector, or a word that might come next. */
export interface Unit {
  kind: "head" | "detector" | "word";
  /** Counts from 0. Words come after the last layer. */
  layer: number;
  index: number;
}

export function watch(model: Transformer, words: readonly number[]): Activity {
  const meaning = lookUp(model.meanings, words);
  const position = lookUp(model.positions, [...words.keys()]);
  const rows = [add(meaning, position)];
  const layers = model.layers.map((layer): LayerActivity => {
    const headsRead = normalize(rows.at(-1)!);
    const found = layer.heads.map((head) => head.lookBack(headsRead));
    const informed = add(rows.at(-1)!, multiply(joinColumns(found), layer.combine));
    const detectorsRead = normalize(informed);
    const firing = relu(add(multiply(detectorsRead, layer.detect), layer.eagerness));
    rows.push(informed, add(informed, multiply(firing, layer.respond)));
    return {
      headsRead, detectorsRead, firing,
      attention: layer.heads.map((head) => head.attention(headsRead)),
      added: found.map((each, head) => multiply(each, blockOf(model, layer.combine, head))),
    };
  });
  const scores = rows.filter((_, i) => i % 2 === 0).map((each) => model.score(each));
  return {
    model, words, meaning, position, rows, layers,
    scoresRead: normalize(rows.at(-1)!), scores: scores.at(-1)!, peeks: scores.map((each) => softmax(each)),
  };
}

/**
 * How much each number in the row below contributes to a unit, for the word at position `at`. For a detector and for a
 * next word, that is the number times its weight, and it may count against. A head compares words instead of adding
 * up, so there we can only say how much each number shapes its question.
 */
export function flowInto({ model, layers, scoresRead }: Activity, at: number, { kind, layer, index }: Unit): Float64Array {
  if (kind === "word") return rowOf(scoresRead, at).map((value, i) => value * rowOf(model.toScores, i)[index]);
  const { detect, heads } = model.layers[layer];
  if (kind === "detector") return rowOf(layers[layer].detectorsRead, at).map((value, i) => value * rowOf(detect, i)[index]);
  const { toQuery } = heads[index];
  return rowOf(layers[layer].headsRead, at).map((value, i) => Math.abs(value) * Math.hypot(...rowOf(toQuery, i)));
}

/** The lines that go into a detector, strongest first. Each is a number that belongs to the story, times a weight that never changes. */
export function linesInto(activity: Activity, at: number, unit: Unit): { index: number; value: number; weight: number; amount: number }[] {
  const { detect } = activity.model.layers[unit.layer];
  const values = rowOf(activity.layers[unit.layer].detectorsRead, at);
  return [...flowInto(activity, at, unit)]
    .map((amount, index) => ({ index, value: values[index], weight: rowOf(detect, index)[unit.index], amount }))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
}

/** How much a unit adds to each number in the row above it. The next words are the end, so nothing comes after them. */
export function flowOutOf({ model, layers }: Activity, at: number, { kind, layer, index }: Unit): Float64Array {
  if (kind === "word") return new Float64Array(0);
  if (kind === "head") return rowOf(layers[layer].added[index], at);
  const strength = rowOf(layers[layer].firing, at)[index];
  return rowOf(model.layers[layer].respond, index).map((weight) => strength * weight);
}

/**
 * What each word passes along to the word at position `at` through one head. Row = a word it looks at. Together, the
 * rows add up to everything that the head adds there.
 */
export function passedAlong({ model, layers }: Activity, at: number, { layer, index }: Unit): Grid {
  const { heads, combine } = model.layers[layer];
  const { headsRead, attention } = layers[layer];
  const offers = multiply(multiply(headsRead, heads[index].toValue), blockOf(model, combine, index));
  const shares = rowOf(attention[index], at);
  offers.values.forEach((value, i) => (offers.values[i] = value * shares[Math.floor(i / offers.columns)]));
  return offers;
}

/** The heads' findings lie next to each other, so each head has its own block of rows in 'combine'. */
export function blockOf({ shape }: Transformer, combine: Grid, head: number): Grid {
  const rows = shape.size / shape.heads;
  const block = new Grid(rows, shape.size);
  block.values.set(combine.values.subarray(head * rows * shape.size, (head + 1) * rows * shape.size));
  return block;
}

export function rowOf(grid: Grid, row: number): Float64Array {
  return grid.values.subarray(row * grid.columns, (row + 1) * grid.columns);
}
