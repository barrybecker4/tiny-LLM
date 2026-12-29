// The simplest thing that can learn to predict the next word. It sees only the current word, and keeps
// one row of scores for each word it might see. It is not part of our model. It shows that the learning
// engine works, and how far you can get without looking back at the story.

import { Grid } from "../model/grid.ts";
import { Learner } from "../model/learner.ts";
import { lookUp, softmax, surprise } from "../model/operations.ts";
import type { Random } from "../model/random.ts";
import { writeStory, type StorySet } from "../model/stories.ts";
import { encode, END, WORDS } from "../model/words.ts";

export class Guesser {
  /** Row = the word it sees. Column = a word that might come next. */
  readonly scores: Grid;
  private readonly learner: Learner;

  constructor(random: Random) {
    this.scores = Grid.random(random, WORDS.length, WORDS.length, 0.01);
    this.learner = new Learner([this.scores]);
  }

  /** How surprised it is by each next word in a text, on average. */
  surpriseAt(text: readonly number[]): Grid {
    return surprise(lookUp(this.scores, text.slice(0, -1)), text.slice(1));
  }

  /** Learns from one text, and returns how surprised it was beforehand. */
  practice(text: readonly number[], stepSize: number): number {
    const mistake = this.surpriseAt(text);
    mistake.findSlopes();
    this.learner.nudge(stepSize);
    return mistake.values[0];
  }

  /** The chance it gives to each word that might follow this one, from most to least likely. */
  guessesAfter(word: string): { word: string; chance: number }[] {
    const chances = softmax(lookUp(this.scores, encode(word))).values;
    return WORDS.map((next, i) => ({ word: next, chance: chances[i] })).sort((a, b) => b.chance - a.chance);
  }
}

/** Whole stories as numbers, each with its question, answer and end mark. */
export function writeTexts(random: Random, set: StorySet, count: number): number[][] {
  return Array.from({ length: count }, () => {
    const { text, question, answer } = writeStory(random, set);
    return encode(`${text} ${question} ${answer} ${END}`);
  });
}

/** Average surprise per word over many texts, for anything that guesses next words. */
export function averageSurprise(guesser: Pick<Guesser, "surpriseAt">, texts: number[][]): number {
  let total = 0;
  let words = 0;
  for (const text of texts) {
    total += guesser.surpriseAt(text).values[0] * (text.length - 1);
    words += text.length - 1;
  }
  return total / words;
}

/**
 * The lowest average surprise that is possible on these texts if you see only the current word.
 * No learning is needed: it comes from counting how often each word really follows each other word.
 */
export function lowestPossibleSurprise(texts: number[][]): number {
  const pairs = new Map<string, number>();
  const firsts = new Map<number, number>();
  let total = 0;
  for (const text of texts) {
    for (let i = 1; i < text.length; i++) {
      const pair = `${text[i - 1]} ${text[i]}`;
      pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
      firsts.set(text[i - 1], (firsts.get(text[i - 1]) ?? 0) + 1);
      total++;
    }
  }
  let surprise = 0;
  for (const [pair, count] of pairs) surprise -= count * Math.log(count / firsts.get(Number(pair.split(" ")[0]))!);
  return surprise / total;
}
