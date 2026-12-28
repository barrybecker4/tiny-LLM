// The word list. A model only sees numbers, so every word gets its own.

import { PEOPLE, PLACES, THINGS } from "./world.ts";

/** Marks the end of a story, so the model can learn when to stop writing. */
export const END = "<end>";

/** Every word the model will ever know. A word's position in this list is its number. */
export const WORDS: readonly string[] = [
  END, ".", "?", "Where", "Who", "is", "has", "the", "to", "went", "took", "gave",
  ...PEOPLE, ...PLACES, ...THINGS,
];

const numberOf = new Map(WORDS.map((word, number) => [word, number]));

/** Turns text into numbers. Punctuation marks count as words of their own. */
export function encode(text: string): number[] {
  const words = text.match(/<end>|\w+|[^\w\s]/g) ?? [];
  return words.map((word) => {
    const number = numberOf.get(word);
    if (number === undefined) throw new Error(`"${word}" is not a word in this tiny world.`);
    return number;
  });
}

/** Turns numbers back into text. */
export function decode(numbers: readonly number[]): string {
  return numbers.map((number) => WORDS[number]).join(" ").replace(/ ([.?])/g, "$1");
}
