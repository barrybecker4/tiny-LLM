// Everything about the text you type: checking its words, finding the question, and knowing the right answer.

import { PEOPLE, THINGS } from "../model/world.ts";
import { WORDS } from "../model/words.ts";
import { answerFromText, findMistake } from "../support/checker.ts";

const spellings = new Map(WORDS.map((word) => [word.toLowerCase(), word]));

/** Forgives wrong capitals: "where is ann?" becomes "Where is Ann?". */
export function fixCapitals(text: string): string {
  return text.replace(/\w+/g, (word) => spellings.get(word.toLowerCase()) ?? word);
}

/** The words and marks in a text that the model has never seen, each listed once. */
export function unknownWords(text: string): string[] {
  const words = text.match(/<end>|\w+|[^\w\s]/g) ?? [];
  return [...new Set(words.filter((word) => !WORDS.includes(word)))];
}

/** Separates the question at the end of a text, if there is one, from the story before it. */
export function splitQuestion(text: string): { story: string; question: string } {
  const question = text.match(/[^.?]*\?\s*$/)?.[0] ?? "";
  return { story: text.slice(0, text.length - question.length).trim(), question: question.trim() };
}

/** Every question that makes sense for a story: about each person and each thing in it. */
export function questionsAbout(story: string): string[] {
  const mentioned = (names: readonly string[]) => names.filter((name) => new RegExp(`\\b${name}\\b`).test(story));
  const things = mentioned(THINGS);
  return [
    ...things.map((thing) => `Where is the ${thing}?`),
    ...things.map((thing) => `Who has the ${thing}?`),
    ...mentioned(PEOPLE).map((person) => `Where is ${person}?`),
  ];
}

/** What a separate checker, which follows the rules instead of guessing, says about a text. */
export type Verdict = { answer: string } | { problem: string };

export function check(text: string): Verdict {
  const { story, question } = splitQuestion(text);
  try {
    const mistake = findMistake(story);
    return mistake ? { problem: mistake } : { answer: answerFromText(story, question) };
  } catch (error) {
    return { problem: (error as Error).message };
  }
}
