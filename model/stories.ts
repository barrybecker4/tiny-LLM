// Writes random stories about the tiny world, each ending in a question with a known answer.

import { between, pick, type Random } from "./random.ts";
import { describe, PEOPLE, PLACES, THINGS, World, type Event, type Person, type Thing } from "./world.ts";

export const QUESTION_KINDS = ["where is person", "who has thing", "where is thing"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

export interface Question {
  kind: QuestionKind;
  question: string;
  answer: string;
}

/** A story with one question. This is what we test the model on. */
export interface Story extends Question {
  text: string;
}

/** A story with several questions. This is what the model practices on, to learn more from each story. */
export interface Lesson {
  text: string;
  questions: Question[];
}

export const QUESTIONS_PER_LESSON = 6;

/** Practice stories are for training. Test stories are kept hidden from the model until we score it. */
export type StorySet = "practice" | "test";

/** Writes one story. Stories that land in the wrong set, or can't support the question, are thrown away. */
export function writeStory(random: Random, set: StorySet): Story {
  const kind = pick(random, QUESTION_KINDS);
  while (true) {
    const { text, world } = tellEvents(random, between(random, 1, 3), ["went", "took", "gave"]);
    if (setOf(text) !== set) continue;
    const question = ask(random, kind, world);
    if (question) return { text, ...question };
  }
}

/**
 * Writes one practice story and asks about it several times. The same question may come up twice.
 * These stories have extra exercise in what is hardest to learn. There are always 3 things to keep apart, and
 * things change hands more often. With ordinary stories, the model stays stuck for a long time on a lazy
 * shortcut: it says who took or got something last, no matter which thing you ask about.
 */
export function writeLesson(random: Random): Lesson {
  const tell = () => tellEvents(random, 3, ["went", "took", "gave", "gave", "gave"]);
  let { text, world } = tell();
  while (setOf(text) !== "practice") ({ text, world } = tell());
  const questions: Question[] = [];
  while (questions.length < QUESTIONS_PER_LESSON) {
    const question = ask(random, pick(random, QUESTION_KINDS), world);
    if (question) questions.push(question);
  }
  return { text, questions };
}

/** Every story belongs to one set forever, decided by its text alone, so the sets can never overlap. */
export function setOf(text: string): StorySet {
  let hash = 0; // Scrambles the letters into one big number. About 1 story in 10 is for testing.
  for (const letter of text) hash = (Math.imul(hash, 31) + letter.charCodeAt(0)) >>> 0;
  return hash % 10 === 0 ? "test" : "practice";
}

type Action = Event["action"];

/** Makes 3 to 8 things happen, one after another, to a small cast of characters. */
function tellEvents(random: Random, thingCount: number, actions: Action[]): { text: string; world: World } {
  const people = choose(random, PEOPLE, between(random, 3, 4));
  const things = choose(random, THINGS, thingCount);
  const world = new World();
  const sentences: string[] = [];
  const length = between(random, 3, 8);
  while (sentences.length < length) {
    const event = imagineEvent(random, world, people, things, actions);
    if (!world.allows(event)) continue;
    world.apply(event);
    sentences.push(describe(event));
  }
  return { text: sentences.join(" "), world };
}

/** Makes up something that might happen next. The world decides whether it is allowed. */
function imagineEvent(random: Random, world: World, people: Person[], things: Thing[], actions: Action[]): Event {
  const person = pick(random, people);
  const thing = pick(random, things);
  const place = pick(random, PLACES);
  switch (pick(random, actions)) {
    case "went": return { action: "went", person, place };
    case "took": return { action: "took", person, thing, place };
    case "gave": {
      const giver = world.holderOf(thing) ?? person;
      return { action: "gave", person: giver, thing, receiver: pick(random, people) };
    }
  }
}

/** Asks about something the story has settled, or returns undefined if there is nothing to ask. */
function ask(random: Random, kind: QuestionKind, world: World): Question | undefined {
  if (kind === "where is person") {
    const person = pick(random, PEOPLE.filter((p) => world.placeOf(p)));
    return { kind, question: `Where is ${person}?`, answer: world.placeOf(person)! };
  }
  const known = THINGS.filter((t) => world.holderOf(t));
  if (known.length === 0) return undefined;
  const thing = pick(random, known);
  return kind === "who has thing"
    ? { kind, question: `Who has the ${thing}?`, answer: world.holderOf(thing)! }
    : { kind, question: `Where is the ${thing}?`, answer: world.placeOfThing(thing)! };
}

/** Picks several different items. */
function choose<T>(random: Random, items: readonly T[], count: number): T[] {
  const chosen = new Set<T>();
  while (chosen.size < count) chosen.add(pick(random, items));
  return [...chosen];
}
