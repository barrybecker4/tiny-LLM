// The first exam for a new model: can it learn a few stories by heart? Memorizing is much easier than
// understanding, so a model that can't even do this has something broken inside.

import { Learner } from "../model/learner.ts";
import type { Transformer } from "../model/transformer.ts";
import { chancesAfter, likeliest, writeOn } from "../model/writer.ts";
import { decode } from "../model/words.ts";

/** Practices the same texts for some rounds. In each round it reads them all, then nudges its numbers once. */
export function practiceSameTexts(model: Transformer, learner: Learner, texts: number[][], rounds: number): void {
  for (let round = 0; round < rounds; round++) {
    for (const text of texts) model.surpriseAt(text).findSlopes();
    learner.nudge(0.003);
  }
}

/**
 * The places where the model's best guess is not a word that really comes next. If several of the texts begin
 * the same way, nobody could know which one this is, so the next word of any of them counts as right.
 */
export function wrongGuesses(model: Transformer, texts: number[][]): string[] {
  const wrong: string[] = [];
  for (const text of texts) {
    for (let length = 1; length < text.length; length++) {
      const start = text.slice(0, length);
      const possible = texts.filter((other) => startsWith(other, start)).map((other) => other[length]);
      if (!possible.includes(likeliest(chancesAfter(model, start)))) wrong.push(decode(start));
    }
  }
  return wrong;
}

/** Gives the model just enough of a text to tell it from the others. Can it write the rest, word for word? */
export function canRecite(model: Transformer, text: number[], texts: number[][]): boolean {
  return writeOn(model, decode(shortestClue(text, texts)), likeliest) === decode(text);
}

/** The shortest beginning that no other text shares. */
export function shortestClue(text: number[], texts: number[][]): number[] {
  let length = 1;
  while (texts.filter((other) => startsWith(other, text.slice(0, length))).length > 1) length++;
  return text.slice(0, length);
}

function startsWith(text: number[], start: number[]): boolean {
  return start.every((word, i) => text[i] === word);
}
