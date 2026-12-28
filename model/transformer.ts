// The model itself: a transformer. Large chatbots are built from the same parts, only far bigger.
// It reads some words and, after each one, gives a score to every word that might come next.

import { Grid } from "./grid.ts";
import {
  add, hideFuture, joinColumns, lookUp, multiply, normalize, relu, scale, softmax, surprise, transpose,
} from "./operations.ts";
import type { Random } from "./random.ts";
import { QUESTIONS_PER_LESSON } from "./stories.ts";
import { WORDS } from "./words.ts";

/** The most words a text can have: 8 sentences of 8 words, then questions of 5 words with their answers, and <end>. */
export const LONGEST_TEXT = 8 * 8 + (5 + 1) * QUESTIONS_PER_LESSON + 1;

/** How big to build the model. */
export interface Shape {
  /** How many numbers describe each word while the model thinks about it. */
  size: number;
  /** How many rounds of thinking. Finding a thing takes several: who has it, then where that person is. */
  layers: number;
  /** How many attention heads each layer has. They share the size, so it must divide evenly. */
  heads: number;
  /** How many patterns the small network in each layer can look for. */
  detectors: number;
  /** How fast older words fade for each head. If there are more heads, the list starts over. */
  fades: number[];
}

export const USUAL_SHAPE: Shape = { size: 64, layers: 4, heads: 8, detectors: 64, fades: [1, 1 / 2, 1 / 4, 0] };

export class Transformer {
  /** One row for each word it knows. Training turns these random numbers into something like a meaning. */
  readonly meanings: Grid;
  /** One row for each position in a text: first word, second word, and so on. */
  readonly positions: Grid;
  readonly layers: Layer[];
  /** Turns a word's finished row into a score for every word that might come next. */
  readonly toScores: Grid;
  readonly shape: Shape;

  constructor(random: Random, shape: Shape = USUAL_SHAPE) {
    const { size, layers } = shape;
    this.shape = shape;
    // These start out big, so that the layers can't drown out which word is where.
    this.meanings = Grid.random(random, WORDS.length, size, 0.4);
    this.positions = Grid.random(random, LONGEST_TEXT, size, 0.4);
    this.layers = Array.from({ length: layers }, () => new Layer(random, shape));
    // Starting close to 0 makes all the scores nearly equal, so an untrained model has no favorite words.
    this.toScores = Grid.random(random, size, WORDS.length, 0.01);
  }

  /** Every adjustable number in the model. */
  get grids(): Grid[] {
    return [this.meanings, this.positions, ...this.layers.flatMap((layer) => layer.grids), this.toScores];
  }

  /** Row = a word it has read. Column = a word that might come right after it. */
  scoresFor(words: readonly number[]): Grid {
    return this.score(this.stages(words).at(-1)!);
  }

  /** One row of numbers for each word, at every stage: first before any layer, then after each one. */
  stages(words: readonly number[]): Grid[] {
    if (words.length > LONGEST_TEXT) throw new Error(`A text can have at most ${LONGEST_TEXT} words.`);
    // Attention sees a pile of words, not a line of them. Unless we add each word's position to its
    // meaning, "Ann gave the ball to Bill" and "Bill gave the ball to Ann" would look nearly the same.
    const stages = [add(lookUp(this.meanings, words), lookUp(this.positions, [...words.keys()]))];
    for (const layer of this.layers) stages.push(layer.process(stages.at(-1)!));
    return stages;
  }

  /** The last step: turns each word's row into a score for every word that might come next. */
  score(rows: Grid): Grid {
    return multiply(normalize(rows), this.toScores);
  }

  /**
   * How surprised the model is by each next word in a text, on average. This is what training shrinks.
   * If some words matter more than others, give an importance for every word in the text.
   */
  surpriseAt(text: readonly number[], importance?: readonly number[]): Grid {
    return surprise(this.scoresFor(text.slice(0, -1)), text.slice(1), importance?.slice(1));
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

  constructor(random: Random, { size, heads, detectors, fades }: Shape) {
    if (size % heads !== 0) throw new Error(`${heads} heads can't share ${size} numbers evenly.`);
    this.heads = Array.from({ length: heads }, (_, i) => new Head(random, size, size / heads, fades[i % fades.length]));
    this.combine = startingGrid(random, size, size);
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
 * What we do choose is how fast words fade with distance. In a story, the latest news is what counts, so
 * some heads see little beyond the last few words. Others see the whole story equally well.
 */
export class Head {
  readonly toQuery: Grid;
  readonly toKey: Grid;
  readonly toValue: Grid;
  private readonly fade: number;

  constructor(random: Random, size: number, headSize: number, fade = 0) {
    this.fade = fade;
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
    return softmax(hideFuture(scale(matches, 1 / Math.sqrt(queries.columns)), this.fade));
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
