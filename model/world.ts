// The tiny world: who and what exists, what can happen, and what is true afterward.

export const PEOPLE = ["Ann", "Bill", "Kim", "Barry", "Mia", "Brian", "Shanna", "Carl", "Zoe", "Veronica"] as const;
export const PLACES = ["bedroom", "garage", "garden", "hallway", "kitchen", "library", "office", "park"] as const;
export const THINGS = ["apple", "ball", "book", "cup", "hat", "key", "lamp", "phone"] as const;

export type Person = (typeof PEOPLE)[number];
export type Place = (typeof PLACES)[number];
export type Thing = (typeof THINGS)[number];

export type Event =
  | { action: "went"; person: Person; place: Place }
  | { action: "took"; person: Person; thing: Thing; place: Place }
  | { action: "gave"; person: Person; thing: Thing; receiver: Person };

/** Keeps track of what is true. People and things are unknown until a story mentions them. */
export class World {
  private places = new Map<Person, Place>();
  private holders = new Map<Thing, Person>();

  placeOf(person: Person): Place | undefined {
    return this.places.get(person);
  }

  holderOf(thing: Thing): Person | undefined {
    return this.holders.get(thing);
  }

  /** A thing is wherever its holder is. Finding it takes two steps: who has it, then where they are. */
  placeOfThing(thing: Thing): Place | undefined {
    const holder = this.holderOf(thing);
    return holder && this.placeOf(holder);
  }

  /** Could this happen next, given everything that has happened so far? */
  allows(event: Event): boolean {
    const here = this.placeOf(event.person);
    if (event.action === "went") return event.place !== here;

    const holder = this.holderOf(event.thing);
    if (event.action === "took") {
      return event.place !== here && holder === undefined;
    }
    // You can only give away what you have, to someone who is with you.
    // Someone the story has not placed yet could be anywhere, so they may turn out to be here.
    const receiverPlace = this.placeOf(event.receiver);
    return holder === event.person && event.receiver !== event.person
      && (receiverPlace === undefined || receiverPlace === here);
  }

  /** Makes an event happen by updating what is true. */
  apply(event: Event): void {
    if (event.action === "gave") {
      this.holders.set(event.thing, event.receiver);
      this.places.set(event.receiver, this.placeOf(event.person)!);
      return;
    }
    if (event.action === "took") this.holders.set(event.thing, event.person);
    this.places.set(event.person, event.place);
  }
}

/** Describes an event in the one fixed way this world has of saying it. */
export function describe(event: Event): string {
  switch (event.action) {
    case "went": return `${event.person} went to the ${event.place}.`;
    case "took": return `${event.person} took the ${event.thing} to the ${event.place}.`;
    case "gave": return `${event.person} gave the ${event.thing} to ${event.receiver}.`;
  }
}
