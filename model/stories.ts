// Writes random stories about the tiny world, each ending in a question with a known answer.

import { between, pick, type Random } from "./random.ts";
import { describe, PEOPLE, PLACES, THINGS, World, type Event, type Person, type Thing } from "./world.ts";

export const QUESTION_KINDS = ["where is person", "who has thing", "where is thing"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

export interface Story {
  text: string;
  kind: QuestionKind;
  question: string;
  answer: string;
}

/** Practice stories are for training. Test stories are kept hidden from the model until we score it. */
export type StorySet = "practice" | "test";

/** Writes one story. Stories that land in the wrong set, or can't support the question, are thrown away. */
export function writeStory(random: Random, set: StorySet): Story {
  const kind = pick(random, QUESTION_KINDS);
  while (true) {
    const { text, world } = tellEvents(random);
    if (setOf(text) !== set) continue;
    const story = ask(random, kind, text, world);
    if (story) return story;
  }
}

/** Every story belongs to one set forever, decided by its text alone, so the sets can never overlap. */
export function setOf(text: string): StorySet {
  let hash = 0; // Scrambles the letters into one big number. About 1 story in 10 is for testing.
  for (const letter of text) hash = (Math.imul(hash, 31) + letter.charCodeAt(0)) >>> 0;
  return hash % 10 === 0 ? "test" : "practice";
}

/** Makes 3 to 8 things happen, one after another, to a small cast of characters. */
function tellEvents(random: Random): { text: string; world: World } {
  const people = choose(random, PEOPLE, between(random, 3, 4));
  const things = choose(random, THINGS, between(random, 1, 3));
  const world = new World();
  const sentences: string[] = [];
  const length = between(random, 3, 8);
  while (sentences.length < length) {
    const event = imagineEvent(random, world, people, things);
    if (!world.allows(event)) continue;
    world.apply(event);
    sentences.push(describe(event));
  }
  return { text: sentences.join(" "), world };
}

/** Makes up something that might happen next. The world decides whether it is allowed. */
function imagineEvent(random: Random, world: World, people: Person[], things: Thing[]): Event {
  const person = pick(random, people);
  const thing = pick(random, things);
  const place = pick(random, PLACES);
  switch (pick(random, ["went", "took", "gave"] as const)) {
    case "went": return { action: "went", person, place };
    case "took": return { action: "took", person, thing, place };
    case "gave": {
      const giver = world.holderOf(thing) ?? person;
      return { action: "gave", person: giver, thing, receiver: pick(random, people) };
    }
  }
}

/** Asks about something the story has settled, or returns undefined if there is nothing to ask. */
function ask(random: Random, kind: QuestionKind, text: string, world: World): Story | undefined {
  if (kind === "where is person") {
    const person = pick(random, PEOPLE.filter((p) => world.placeOf(p)));
    return { text, kind, question: `Where is ${person}?`, answer: world.placeOf(person)! };
  }
  const known = THINGS.filter((t) => world.holderOf(t));
  if (known.length === 0) return undefined;
  const thing = pick(random, known);
  return kind === "who has thing"
    ? { text, kind, question: `Who has the ${thing}?`, answer: world.holderOf(thing)! }
    : { text, kind, question: `Where is the ${thing}?`, answer: world.placeOfThing(thing)! };
}

/** Picks several different items. */
function choose<T>(random: Random, items: readonly T[], count: number): T[] {
  const chosen = new Set<T>();
  while (chosen.size < count) chosen.add(pick(random, items));
  return [...chosen];
}
