// The scorecard: how many questions of each kind does the model get right?

import { QUESTION_KINDS, type QuestionKind, type Story } from "./stories.ts";
import type { Transformer } from "./transformer.ts";
import { answer } from "./writer.ts";

/** For each kind of question, the share of right answers, from 0 to 1. */
export type Scorecard = Record<QuestionKind, number>;

/** Scores a model on some stories. To test understanding, use stories it has never practiced on. */
export function scoreModel(model: Transformer, stories: Story[]): Scorecard {
  const right = stories.filter((story) => answer(model, story.text, story.question) === story.answer);
  const share = (kind: QuestionKind) => count(right, kind) / count(stories, kind);
  return Object.fromEntries(QUESTION_KINDS.map((kind) => [kind, share(kind)])) as Scorecard;
}

function count(stories: Story[], kind: QuestionKind): number {
  return stories.filter((story) => story.kind === kind).length;
}
