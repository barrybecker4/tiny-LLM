// Training: read practice stories, measure the mistakes, nudge the numbers, and repeat many thousands of times.

import { Learner } from "./learner.ts";
import type { Random } from "./random.ts";
import { load } from "./snapshot.ts";
import { writeLesson } from "./stories.ts";
import { Team } from "./team.ts";
import type { Transformer } from "./transformer.ts";
import { encode, END } from "./words.ts";

export interface Plan {
  /** How many practice stories to read in total. Every one is new, so there is no point in memorizing. */
  stories: number;
  /** How many stories to read before each nudge. Their slopes add up, which evens out odd examples. */
  storiesPerNudge: number;
  /** How far to nudge at most. */
  stepSize: number;
  /** How many nudges to take before reaching the full step size. */
  warmUp: number;
}

export const USUAL_PLAN: Plan = { stories: 300_000, storiesPerNudge: 8, stepSize: 0.0015, warmUp: 500 };

/**
 * How much more an answer counts than any other word. Most words in a story can't be predicted, because
 * nobody knows who will move next. Answers can, so they are where there is something to learn.
 */
const ANSWER_IMPORTANCE = 20;

/** Something to practice on: the words of a text, and how much each of them counts. */
export interface Exercise {
  words: number[];
  importance: number[];
}

/** Turns a new practice story, with its questions and answers, into an exercise. */
export function writeExercise(random: Random): Exercise {
  const { text, questions } = writeLesson(random);
  const exercise: Exercise = { words: [], importance: [] };
  const append = (part: string, importance: number) => {
    const words = encode(part);
    exercise.words.push(...words);
    exercise.importance.push(...words.map(() => importance));
  };
  append(text, 1);
  for (const { question, answer } of questions) {
    append(question, 1);
    append(answer, ANSWER_IMPORTANCE);
  }
  append(END, 1);
  return exercise;
}

/** Starts with small steps, then takes big ones, then ever smaller ones to settle down at the end. */
export function stepSizeAt(nudge: number, plan: Plan): number {
  const nudges = plan.stories / plan.storiesPerNudge;
  return plan.stepSize * Math.min(1, (nudge + 1) / plan.warmUp) * (1 - nudge / nudges);
}

/** Trains a model. After every nudge, it reports how many stories it has read and how surprised it was. */
export async function* train(model: Transformer, random: Random, plan: Plan = USUAL_PLAN) {
  const learner = new Learner(model.grids);
  const team = new Team(plan.storiesPerNudge);
  try {
    for (let nudge = 0; nudge * plan.storiesPerNudge < plan.stories; nudge++) {
      const exercises = Array.from({ length: plan.storiesPerNudge }, () => writeExercise(random));
      const { slopes, surprise } = await team.study(model, exercises);
      load(model, slopes, "slopes");
      learner.nudge(stepSizeAt(nudge, plan));
      yield { practiced: (nudge + 1) * plan.storiesPerNudge, surprise: surprise / plan.storiesPerNudge };
    }
  } finally {
    team.goHome();
  }
}
