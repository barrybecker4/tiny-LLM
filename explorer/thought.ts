// One moment in the model's thinking: which word we are looking from, in which layer, and through which head.
// The functions here pick the numbers for that moment out of a recording. They don't draw anything.

import type { Grid } from "../model/grid.ts";
import type { Recording } from "../model/recorder.ts";
import { WORDS } from "../model/words.ts";

export interface Thought {
  /** The numbers of the words the model read. */
  words: number[];
  recording: Recording;
  /** The position of the word we are looking from. */
  from: number;
  /** 0 is before the first layer, 1 is the first layer, and so on. */
  layer: number;
  /** One head, or undefined to blend all the heads of the layer equally. */
  head?: number;
}

export interface Guess {
  word: string;
  chance: number;
}

/** How much one head looks at each word. */
export function sharesOfHead({ words, recording, from, layer }: Thought, head: number): Float64Array {
  return rowOf(recording.attention[layer - 1][head], from, words.length);
}

/** How much the word we look from looks at each word. Before the first layer, it hasn't looked at anything. */
export function shares(thought: Thought): Float64Array {
  const { words, recording, layer, head } = thought;
  const blend = new Float64Array(words.length);
  if (layer === 0) return blend;
  if (head !== undefined) return sharesOfHead(thought, head);
  const heads = recording.attention[layer - 1].length;
  for (let h = 0; h < heads; h++) sharesOfHead(thought, h).forEach((share, i) => (blend[i] += share / heads));
  return blend;
}

/** The likeliest next words after the word we look from, if the model stopped after a layer. Best first. */
export function bestGuesses({ recording, from }: Thought, layer: number, count = 3): Guess[] {
  return best(rowOf(recording.guesses[layer], from, WORDS.length), count);
}

/** The likeliest words, given a chance for every word. Best first. */
export function best(chances: Float64Array, count = 3): Guess[] {
  return [...chances].map((chance, i) => ({ word: WORDS[i], chance })).sort((a, b) => b.chance - a.chance).slice(0, count);
}

/** The first layer from which the best guess never changes again. */
export function settlesAt(thought: Thought): number {
  const last = thought.recording.attention.length;
  const leader = (layer: number) => bestGuesses(thought, layer, 1)[0].word;
  let layer = last;
  while (layer > 0 && leader(layer - 1) === leader(last)) layer--;
  return layer;
}

/** The positions of the words that get the most attention, most first. */
export function mostSeen(all: Float64Array, count: number): number[] {
  return [...all.keys()].sort((a, b) => all[b] - all[a]).slice(0, count);
}

/** How strongly to color a word with this share. The square root keeps small shares visible. */
export function inkFor(share: number): number {
  return Math.sqrt(share);
}

function rowOf(grid: Grid, row: number, width: number): Float64Array {
  return grid.values.subarray(row * width, (row + 1) * width);
}
