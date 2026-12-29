// Tracing a changed name: when we change one name in a story, which positions carry that effect to the answer?

import { Grid } from "../model/grid.ts";
import { lookUp, softmax } from "../model/operations.ts";
import type { Transformer } from "../model/transformer.ts";
import { decode, encode, WORDS } from "../model/words.ts";
import { PEOPLE } from "../model/world.ts";
import { check } from "./text.ts";

/** Two texts that differ in one word, and what the model thinks while it reads each of them. */
export interface Swap {
  model: Transformer;
  /** The position of the word that we changed. */
  at: number;
  words: { before: number[]; after: number[] };
  stages: { before: Grid[]; after: Grid[] };
  /** The model's answer to each text, as the number of a word. */
  answers: { before: number; after: number };
}

export function swapWord(model: Transformer, before: number[], at: number, word: number): Swap {
  const after = before.with(at, word);
  const stages = { before: model.stages(before), after: model.stages(after) };
  const answerTo = (rows: Grid) => {
    const chances = lastChances(model, rows);
    return chances.indexOf(Math.max(...chances));
  };
  const answers = { before: answerTo(stages.before.at(-1)!), after: answerTo(stages.after.at(-1)!) };
  return { model, at, words: { before, after }, stages, answers };
}

/**
 * How much of the effect of the changed name each word carries at one stage, from 0 to 1. To find out, we test
 * the words one at a time. The model reads the changed story, but at this stage we put back that word's row of
 * numbers from the original story. Then the model carries on as usual. If the chance of the original answer
 * moves back toward its original value, this word was carrying the effect. If nothing happens, the effect was
 * somewhere else — or spread across several positions.
 */
export function carriersAt(swap: Swap, stage: number): Float64Array {
  const { model, at, words, stages, answers } = swap;
  const carried = new Float64Array(words.after.length);
  if (answers.before === answers.after) return carried; // The change never reached the answer.
  const chanceOfOld = (rows: Grid) => lastChances(model, rows)[answers.before];
  const low = chanceOfOld(stages.after.at(-1)!);
  const high = chanceOfOld(stages.before.at(-1)!);
  // The words before the change can't know about it, because a word only looks back.
  for (let i = at; i < carried.length; i++) {
    const chances = lastChances(model, finishAfterPutBack(swap, stage, i));
    carried[i] = Math.min(1, Math.max(0, (chances[answers.before] - low) / (high - low)));
  }
  return carried;
}

/**
 * Finishes the changed story after putting the original numbers back at one position, then returns the chance of
 * every next word. Used to show the put-back test as three concrete runs.
 */
export function chancesAfterPutBack(swap: Swap, stage: number, position: number): Float64Array {
  return lastChances(swap.model, finishAfterPutBack(swap, stage, position));
}

/** Runs the remaining layers after putting one original row back into the changed story at this stage. */
function finishAfterPutBack(swap: Swap, stage: number, position: number): Grid {
  let rows = putBack(swap.stages.after[stage], swap.stages.before[stage], position);
  for (const layer of swap.model.layers.slice(stage)) rows = layer.process(rows);
  return rows;
}

/** A copy of a grid, except that one row comes from another grid. */
function putBack(rows: Grid, original: Grid, row: number): Grid {
  const mixed = new Grid(rows.rows, rows.columns);
  mixed.values.set(rows.values);
  const [start, end] = [row * rows.columns, (row + 1) * rows.columns];
  mixed.values.set(original.values.subarray(start, end), start);
  return mixed;
}

/** The chance of every word that might come after the last one. */
function lastChances(model: Transformer, rows: Grid): Float64Array {
  return softmax(model.score(lookUp(rows, [rows.rows - 1]))).values;
}

/** Everyone who could take the place of the person at this position, so that the story still makes sense. */
export function replacements(words: readonly number[], at: number): { word: number; answer: string }[] {
  if (!isPerson(words[at])) return [];
  return PEOPLE.map((person) => encode(person)[0]).filter((word) => word !== words[at]).flatMap((word) => {
    const truth = check(decode(words.with(at, word)));
    return "answer" in truth ? [{ word, answer: truth.answer }] : [];
  });
}

export function isPerson(word: number): boolean {
  return (PEOPLE as readonly string[]).includes(WORDS[word]);
}
