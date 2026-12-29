// The rules of the tiny world, in words. The lesson and every tab show them, and support/checker.ts applies them.

import { make } from "./page.ts";

const RULES = [
  "Someone who takes a thing holds it, and brings it to that place.",
  "Giving moves a thing to another person, who must be in the same place. If the story hasn’t mentioned that person yet, they turn out to be there. "
    + "A thing belongs to someone until they give it away.",
  "A thing is always wherever its holder is. When they go somewhere, it goes with them.",
  "People stay in their last place until they move, and they only move to a new place.",
  "“Took” can only introduce a thing that nobody has taken yet.",
];

/** Where the rules come from. The model learned them without ever seeing this list. */
export const RULES_ORIGIN = "We used these rules to write the practice stories. The model is never shown them. It has to infer them from the examples.";

export function rulesList(): HTMLElement {
  return make("ul", "rules", ...RULES.map((rule) => make("li", "", rule)));
}
