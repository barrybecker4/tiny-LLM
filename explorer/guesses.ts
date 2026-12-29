// Draws the model's best guesses, with a bar for how likely it thinks each one is.

import { make, percent } from "./page.ts";
import type { Guess } from "./thought.ts";

/** The `answer` stands out in blue, wherever it ranks. */
export function guessBars(guesses: Guess[], answer: string): HTMLElement[] {
  return guesses.map(({ word, chance }) => {
    const bar = make("i");
    bar.style.setProperty("--chance", String(chance));
    return make("span", word === answer ? "guess final" : "guess", make("span", "", word), make("span", "", bar), make("span", "", percent(chance)));
  });
}

/** The best guesses under a title, such as "Before surgery". */
export function guessCard(title: string, guesses: Guess[]): HTMLElement {
  return make("div", "guess-card", make("span", "stage-name", title), ...guessBars(guesses, guesses[0].word));
}
