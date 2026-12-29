// The scorecard: how many questions of each kind does the model get right?

import { QUESTION_KINDS, type QuestionKind, type Story } from "./stories.ts";
import type { Transformer } from "./transformer.ts";
import { answer } from "./writer.ts";

/** For each kind of question, the share of right answers, from 0 to 1. */
export type Scorecard = Record<QuestionKind, number>;

/** Use unseen stories, with at least one question of each kind. */
export function scoreModel(model: Transformer, stories: Story[]): Scorecard {
  const scores = {} as Scorecard;
  for (const kind of QUESTION_KINDS) {
    const group = stories.filter((story) => story.kind === kind);
    if (!group.length) throw new Error(`No stories for "${kind}".`);
    const right = group.filter((story) => answer(model, story.text, story.question) === story.answer);
    scores[kind] = right.length / group.length;
  }
  return scores;
}
