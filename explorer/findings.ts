// What we found when we ran each experiment on many stories. "npm run experiments" measures all of this and saves
// it in trained/findings.json, because it is too much work for a web page.

import type { QuestionKind } from "../model/stories.ts";
import { encode } from "../model/words.ts";
import type { HeadPart, Part } from "./parts.ts";

/** Something for each kind of question, usually a number. */
export type PerKind<T = number> = Record<QuestionKind, T>;

/** What we call each kind of question when the numbers are about many stories. */
export const KIND_NAMES: PerKind<string> = {
  "where is person": "Where is a person?", "who has thing": "Who has an object?", "where is thing": "Where is an object?",
};

export interface Findings {
  /** The snapshot of the trained model that all but the first experiment used. */
  file: string;
  learning: {
    /** For each snapshot, in order: how it writes, and how it answers. All are shares from 0 to 1. */
    snapshots: { practiced: number; proper: number; rightKind: number; right: PerKind }[];
    texts: number;
    stories: number;
  };
  surgery: {
    /** The share of right answers with every part working. */
    whole: PerKind;
    /** The same with one part switched off. For a head, also how much of the last word's attention went to the answer. */
    parts: { part: Part; right: PerKind; looksAtAnswer: number }[];
    /** The same for a few heads, but with the gentler kind of surgery. */
    gentle: Record<keyof typeof NOTABLE, PerKind>;
    stories: number;
  };
  news: {
    /** carried[kind][role][stage] is how much of the news the words in a role carry, averaged over all the swaps. */
    carried: PerKind<Record<Role, number[]>>;
    /** How many swaps we followed for each kind of question. */
    swaps: number;
  };
  /** The same for stories in which someone receives the thing and then goes somewhere, if we change who receives it. */
  handover: {
    carried: Record<Stop, number[]>;
    /** How much of the collector's attention goes from the place where they went to the moment they received the thing. */
    looksBack: number;
    swaps: number;
  };
}

/** The heads that our findings are about. Another training run would give these jobs to other heads. */
export const NOTABLE = {
  whoWentWhere: { kind: "head", layer: 0, head: 1 },
  secondStep: { kind: "head", layer: 2, head: 7 },
  onlyLooks: { kind: "head", layer: 2, head: 2 },
  misleading: { kind: "head", layer: 0, head: 2 },
} satisfies Record<string, HeadPart>;

/** The head with which a place finds out what was brought there: it looks back at the moment when that person got it. */
export const COLLECTOR: HeadPart = { kind: "head", layer: 1, head: 7 };

/** Where the news about a handover can be. */
export type Stop = (typeof STOPS)[number];
export const STOPS = ["who receives it", "the place they go to", "any other word", "the question mark"] as const;

/** Where a word stands, compared with the name that we changed. That name is always the first word of a sentence. */
export type Role = (typeof ROLES)[number];
export const ROLES = ["the changed name", "“to” in its sentence", "the place in its sentence", "any other word", "the question mark"] as const;

/** The role of the word at position i, if we changed the name at position `at`. */
export function roleOf(words: readonly number[], at: number, i: number): Role {
  const sentence = words.slice(at, words.indexOf(encode(".")[0], at));
  if (i === words.length - 1) return ROLES[4];
  if (i === at) return ROLES[0];
  if (i === at + sentence.length - 1) return ROLES[2];
  return i === at + sentence.indexOf(encode("to")[0]) ? ROLES[1] : ROLES[3];
}
