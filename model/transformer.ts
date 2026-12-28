// The model itself: a transformer. Large chatbots are built from the same parts, only far bigger.
// It reads some words and, after each one, gives a score to every word that might come next.

import { Grid } from "./grid.ts";
import {
  add, hideFuture, joinColumns, lookUp, multiply, normalize, relu, scale, softmax, surprise, transpose,
} from "./operations.ts";
import type { Random } from "./random.ts";
import { WORDS } from "./words.ts";

/** The most words a text can have. There is room for 8 sentences of 8 words, a question of 5, the answer and <end>. */
export const LONGEST_TEXT = 8 * 8 + 5 + 2;

/** How big to build the model. */
export interface Shape {
  /** How many numbers describe each word while the model thinks about it. */
  size: number;
  layers: number;
  /** How many attention heads each layer has. They share the size, so it must divide evenly. */
  heads: number;
}

export const USUAL_SHAPE: Shape = { size: 64, layers: 2, heads: 4 };

export class Transformer {
  /** One row for each word it knows. Training turns these random numbers into something like a meaning. */
  readonly meanings: Grid;
  /** One row for each position in a text: first word, second word, and so on. */
  readonly positions: Grid;
  readonly layers: Layer[];
  /** Turns a word's finished row into a score for every word that might come next. */
  readonly toScores: Grid;

  constructor(random: Random, { size, layers, heads }: Shape = USUAL_SHAPE) {
    this.meanings = startingGrid(random, WORDS.length, size);
    this.positions = startingGrid(random, LONGEST_TEXT, size);
    this.layers = Array.from({ length: layers }, () => new Layer(random, size, heads));
    // Starting close to 0 makes all the scores nearly equal, so an untrained model has no favorite words.
    this.toScores = Grid.random(random, size, WORDS.length, 0.01);
  }

  /** Every adjustable number in the model. */
  get grids(): Grid[] {
    return [this.meanings, this.positions, ...this.layers.flatMap((layer) => layer.grids), this.toScores];
  }

  /** Row = a word it has read. Column = a word that might come right after it. */
  scoresFor(words: readonly number[]): Grid {
    if (words.length > LONGEST_TEXT) throw new Error(`A text can have at most ${LONGEST_TEXT} words.`);
    // Attention sees a pile of words, not a line of them. Unless we add each word's position to its
    // meaning, "Ann gave the ball to Bob" and "Bob gave the ball to Ann" would look nearly the same.
    let rows = add(lookUp(this.meanings, words), lookUp(this.positions, [...words.keys()]));
    for (const layer of this.layers) rows = layer.process(rows);
    return multiply(normalize(rows), this.toScores);
  }

  /** How surprised the model is by each next word in a text, on average. This is what training shrinks. */
  surpriseAt(text: readonly number[]): Grid {
    return surprise(this.scoresFor(text.slice(0, -1)), text.slice(1));
  }
}

/**
 * One round of thinking, in two steps. First, attention lets each word collect information from the words
 * before it. Then a small network works on each word separately, to process what that word collected.
 * Each step adds its result to the word's row instead of replacing it, so nothing learned earlier is lost.
 */
export class Layer {
  readonly heads: Head[];
  /** Mixes what the heads found into one row for each word. */
  readonly combine: Grid;
  /** The small network: spread each row out into detectors, keep those that fire, then squeeze it back. */
  readonly detect: Grid;
  readonly eagerness: Grid;
  readonly respond: Grid;

  constructor(random: Random, size: number, heads: number) {
    if (size % heads !== 0) throw new Error(`${heads} heads can't share ${size} numbers evenly.`);
    this.heads = Array.from({ length: heads }, () => new Head(random, size, size / heads));
    this.combine = startingGrid(random, size, size);
    const detectors = 4 * size;
    this.detect = startingGrid(random, size, detectors);
    this.eagerness = new Grid(1, detectors); // Raising one of these makes that detector fire more easily.
    this.respond = startingGrid(random, detectors, size);
  }

  get grids(): Grid[] {
    return [...this.heads.flatMap((head) => head.grids), this.combine, this.detect, this.eagerness, this.respond];
  }

  process(rows: Grid): Grid {
    const before = normalize(rows);
    const found = joinColumns(this.heads.map((head) => head.lookBack(before)));
    const informed = add(rows, multiply(found, this.combine));

    const detected = relu(add(multiply(normalize(informed), this.detect), this.eagerness));
    return add(informed, multiply(detected, this.respond));
  }
}

/**
 * One attention head: a way for each word to look back at the words before it. Every word gets
 *  - a query, which says what it is looking for;
 *  - a key, which says what it has to offer;
 *  - a value, which is the information it hands over to a word that looks at it.
 * Nobody tells a head what to look for. Training adjusts the three grids that make these.
 */
export class Head {
  readonly toQuery: Grid;
  readonly toKey: Grid;
  readonly toValue: Grid;

  constructor(random: Random, size: number, headSize: number) {
    this.toQuery = startingGrid(random, size, headSize);
    this.toKey = startingGrid(random, size, headSize);
    this.toValue = startingGrid(random, size, headSize);
  }

  get grids(): Grid[] {
    return [this.toQuery, this.toKey, this.toValue];
  }

  /** Row = the word that is looking. Column = the word it looks at. Each row's attention adds up to 1. */
  attention(rows: Grid): Grid {
    const queries = multiply(rows, this.toQuery);
    const keys = multiply(rows, this.toKey);
    // Compares every query with every key. A bigger number is a better match.
    const matches = multiply(queries, transpose(keys));
    // Longer queries and keys give bigger matches. Scaling them down keeps the attention from
    // landing on a single word before the model has learned anything.
    return softmax(hideFuture(scale(matches, 1 / Math.sqrt(queries.columns))));
  }

  /** Gives each word a blend of the values of the words it looks at, with more from the better matches. */
  lookBack(rows: Grid): Grid {
    return multiply(this.attention(rows), multiply(rows, this.toValue));
  }
}

/** Small random numbers to start from. Taller grids get smaller ones, because multiply adds up more of them. */
function startingGrid(random: Random, rows: number, columns: number): Grid {
  return Grid.random(random, rows, columns, 1 / Math.sqrt(rows));
}
