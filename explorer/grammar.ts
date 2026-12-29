// Judges how well the model writes, without caring whether what it says is true.

import type { QuestionKind } from "../model/stories.ts";
import { PEOPLE, PLACES, THINGS } from "../model/world.ts";

const [person, place, thing] = [PEOPLE, PLACES, THINGS].map((names) => `(${names.join("|")})`);

/** Every kind of sentence in the tiny world. */
const PROPER = new RegExp(`^(${[
  `${person} went to the ${place}\\.`, `${person} took the ${thing} to the ${place}\\.`, `${person} gave the ${thing} to ${person}\\.`,
  `Where is (${person}|the ${thing})\\?`, `Who has the ${thing}\\?`,
].join("|")})$`);

export interface Sentence {
  text: string;
  proper: boolean;
  /** The word after a question, which should be its answer. */
  answer?: string;
}

/** Splits a text that the model wrote into sentences, and says which ones are proper. */
export function judge(text: string): Sentence[] {
  const sentences = text.replace(/\s*<end>$/, "").match(/[^.?]+[.?]?|[.?]/g) ?? [];
  const judged: Sentence[] = [];
  for (let sentence of sentences.map((part) => part.trim())) {
    if (judged.at(-1)?.text.endsWith("?")) {
      const [, answer, rest] = sentence.match(/^(\w*)\s*(.*)$/)!;
      judged.at(-1)!.answer = answer;
      sentence = rest;
    }
    if (sentence !== "") judged.push({ text: sentence, proper: PROPER.test(sentence) });
  }
  return judged;
}

/** Is this at least the right kind of word for an answer? A place for "where", and a person for "who". */
export function isRightKind(kind: QuestionKind, answer: string): boolean {
  const names: readonly string[] = kind === "who has thing" ? PEOPLE : PLACES;
  return names.includes(answer);
}
