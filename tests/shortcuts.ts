// Lazy tricks that answer without understanding the story. If one of these scored well,
// a high score from our model would prove nothing, so we measure them first.

import { PEOPLE, PLACES } from "../model/world.ts";
import type { Story } from "../model/stories.ts";

type Shortcut = (story: Story) => string | undefined;

/** The kind of word that would answer the question, in the order the text mentions them. */
function candidates(story: Story, text = story.text): string[] {
  const names: readonly string[] = story.question.startsWith("Who") ? PEOPLE : PLACES;
  return (text.match(/\w+/g) ?? []).filter((word) => names.includes(word));
}

function mostCommon(words: string[]): string | undefined {
  const count = (word: string) => words.filter((other) => other === word).length;
  return words.toSorted((a, b) => count(b) - count(a))[0];
}

/** Only the sentences that name the person or thing being asked about. */
function sentencesAboutSubject(story: Story): string {
  const subject = story.question.match(/(\w+)\?/)![1];
  return story.text.split(". ").filter((sentence) => sentence.match(/\w+/g)!.includes(subject)).join(". ");
}

export const SHORTCUTS: Record<string, Shortcut> = {
  "say the last one mentioned": (story) => candidates(story).at(-1),
  "say the first one mentioned": (story) => candidates(story)[0],
  "say the one mentioned most": (story) => mostCommon(candidates(story)),
  "say the last one mentioned alongside the subject": (story) =>
    candidates(story, sentencesAboutSubject(story)).at(-1),
};

/** The fraction of stories that a shortcut gets right. */
export function score(shortcut: Shortcut, stories: Story[]): number {
  return stories.filter((story) => shortcut(story) === story.answer).length / stories.length;
}
