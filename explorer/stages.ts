// Draws the best guesses before the first layer and after each one, so you can see the answer take shape.

import { find, make, percent } from "./page.ts";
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
    const name = make("span", "stage-name", layer === 0 ? "Before layer 1" : `After layer ${layer}`);
    if (layer === settled) name.append(make("b", "", `“${final}” takes the lead`));
    const guesses = bestGuesses(thought, layer).map(({ word, chance }) => {
      const bar = make("i");
      bar.style.setProperty("--chance", String(chance));
      // The answer keeps its color in every stage, wherever it ranks.
      return make("span", word === final ? "guess final" : "guess",
        make("span", "", word), make("span", "", bar), make("span", "", percent(chance)));
    });
    stage.replaceChildren(name, ...guesses);
    if (layer === thought.layer) stage.setAttribute("aria-current", "step");
    else stage.removeAttribute("aria-current");
  });
}
