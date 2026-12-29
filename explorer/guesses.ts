// Draws the model's best guesses, with a bar for how likely it thinks each one is.

import { WORDS } from "../model/words.ts";
import { labelOf, make, percent } from "./page.ts";
import type { Guess } from "./thought.ts";

/** One of the guesses, usually the model's final one, stands out in blue wherever it ranks. The right answer can get a check mark. */
export function guessBars(guesses: Guess[], blue: string, right?: string): HTMLElement[] {
  return guesses.map(({ word, chance }) => {
    const bar = make("i");
    bar.style.setProperty("--chance", String(chance));
    return make("span", word === blue ? "guess final" : "guess", make("span", "", labelOf(word), word === right ? make("b", "right", " ✓") : ""), make("span", "", bar), make("span", "", percent(chance)));
  });
}

/** Says what the bars mean, right below them. `blue` is what the blue bar stands for. */
export function guessKey(count: number, blue = "the model’s guess"): HTMLElement {
  return make("p", "bars-key", `Blue = ${blue}. Each percentage is the chance of a next word. Showing the ${count} most likely of ${WORDS.length} possibilities.`);
}

/** The best guesses under a title, such as "Before surgery". */
export function guessCard(title: string, guesses: Guess[]): HTMLElement {
  return make("div", "guess-card", make("span", "stage-name", title), ...guessBars(guesses, guesses[0].word));
}
