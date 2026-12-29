// Draws the best guesses before the first layer and after each one, so you can see the answer take shape.

import { guessBars } from "./guesses.ts";
import { find, labelOf, make } from "./page.ts";
import { bestGuesses, settlesAt, type Thought } from "./thought.ts";

const list = find("stages");
let stages: HTMLButtonElement[] = [];

export function buildStages(layers: number, choose: (layer: number) => void): void {
  stages = Array.from({ length: layers + 1 }, (_, layer) => {
    const stage = make("button");
    stage.type = "button";
    stage.addEventListener("click", () => choose(layer));
    return stage;
  });
  list.replaceChildren(...stages.map((stage) => make("li", "", stage)));
}

export function drawStages(thought: Thought): void {
  const settled = settlesAt(thought);
  const final = bestGuesses(thought, stages.length - 1, 1)[0].word;
  stages.forEach((stage, layer) => {
    const name = make("span", "stage-name", layer === 0 ? "Before layer 1: its guess" : `After layer ${layer}: its guess`);
    if (layer === settled) name.append(make("b", "", `“${labelOf(final)}” takes the lead`));
    stage.replaceChildren(name, ...guessBars(bestGuesses(thought, layer), final));
    if (layer === thought.layer) stage.setAttribute("aria-current", "step");
    else stage.removeAttribute("aria-current");
  });
}
