// Training: read practice stories, measure the mistakes, nudge the numbers, and repeat many thousands of times.

import { Learner } from "./learner.ts";
import type { Random } from "./random.ts";
import { load } from "./snapshot.ts";
import { writeLesson } from "./stories.ts";
import { Team } from "./team.ts";
import type { Transformer } from "./transformer.ts";
import { encode, END } from "./words.ts";

export interface Plan {
  /** How many practice stories to generate. A story can repeat by chance. */
  stories: number;
  /** How many stories to read before each nudge. Their slopes add up, which evens out odd examples. */
  storiesPerNudge: number;
  /** How far to nudge at most. */
  stepSize: number;
  /** How many nudges to take before reaching the full step size. */
  warmUp: number;
}

export const USUAL_PLAN: Plan = { stories: 300_000, storiesPerNudge: 8, stepSize: 0.0015, warmUp: 500 };

/** Answers count more because they follow from the story. Who moves next is a random choice. */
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
  const nudges = Math.ceil(plan.stories / plan.storiesPerNudge);
  return plan.stepSize * Math.min(1, (nudge + 1) / plan.warmUp) * (1 - nudge / nudges);
}

/** Trains a model. After every nudge, it reports how many stories it has read and how surprised it was. */
export async function* train(model: Transformer, random: Random, plan: Plan = USUAL_PLAN) {
  const learner = new Learner(model.grids);
  const team = new Team(plan.storiesPerNudge);
  try {
    let practiced = 0;
    for (let nudge = 0; practiced < plan.stories; nudge++) {
      const count = Math.min(plan.storiesPerNudge, plan.stories - practiced);
      const exercises = Array.from({ length: count }, () => writeExercise(random));
      const { slopes, surprise } = await team.study(model, exercises);
      load(model, slopes, "slopes");
      learner.nudge(stepSizeAt(nudge, plan));
      practiced += count;
      yield { practiced, surprise: surprise / count };
    }
  } finally {
    team.goHome();
  }
}
