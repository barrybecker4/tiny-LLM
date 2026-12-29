// Writing. The model only ever guesses one next word, so to write more, we add its guess and ask again.

import { lookUp, softmax } from "./operations.ts";
import type { Random } from "./random.ts";
import { LONGEST_TEXT, type Transformer } from "./transformer.ts";
import { decode, encode, END, WORDS } from "./words.ts";

/** Picks the number of the next word, given a chance for every word the model knows. */
export type Choice = (chances: Float64Array) => number;

/** Always picks the likeliest word. This suits questions, which have one right answer. */
export const likeliest: Choice = (chances) => chances.indexOf(Math.max(...chances));

/** Picks at random, but follows the chances: a word with a chance of 0.3 is picked 3 times in 10. */
export function rollDice(random: Random): Choice {
  return (chances) => {
    let remaining = random();
    const picked = chances.findIndex((chance) => (remaining -= chance) < 0);
    return picked === -1 ? likeliest(chances) : picked; // Rounding can leave a tiny gap after the last word.
  };
}

/** The chance the model gives to each word it knows of coming right after these words. */
export function chancesAfter(model: Transformer, words: readonly number[]): Float64Array {
  if (!words.length) throw new Error("A prediction needs at least one word.");
  const scores = model.scoresFor(words);
  return softmax(lookUp(scores, [words.length - 1])).values;
}

/** Continues a text, one word at a time, until the model ends the story or runs out of room. */
export function writeOn(model: Transformer, start: string, choose: Choice): string {
  const words = encode(start);
  while (words.length < LONGEST_TEXT && WORDS[words.at(-1)!] !== END) {
    words.push(choose(chancesAfter(model, words)));
  }
  return decode(words);
}

/** The model's one-word answer to a question about a story. */
export function answer(model: Transformer, story: string, question: string): string {
  return decode([likeliest(chancesAfter(model, encode(`${story} ${question}`)))]);
}
