// Shows which words every head of a layer draws on most.

import { WORDS } from "../model/words.ts";
import { button, find, labelOf, make, percent } from "./page.ts";
import { mostSeen, sharesOfHead, type Thought } from "./thought.ts";

const list = find("heads");
const title = find("heads-title");
const average = find("average");
/** How many words each card shows. */
const MOST = 3;

/** `choose` is called with a head's number, or with undefined to go back to the average of all of them. */
export function drawHeads(thought: Thought, choose: (head?: number) => void): void {
  const { words, recording, from, layer, head: chosen } = thought;
  list.parentElement!.hidden = layer === 0;
  if (layer === 0) return;
  title.textContent = `The ${recording.attention[layer - 1].length} attention heads of layer ${layer}`;
  const focused = [...list.children].indexOf(document.activeElement!);
  list.replaceChildren(...recording.attention[layer - 1].map((_, head) => {
    const shares = sharesOfHead(thought, head);
    const bars = mostSeen(shares.subarray(0, from + 1), MOST).map((i) => {
      const bar = make("i");
      bar.style.setProperty("--chance", String(shares[i]));
      return make("span", "guess", make("span", "", i === from ? "itself" : labelOf(WORDS[words[i]])), make("span", "", bar), make("span", "", percent(shares[i])));
    });
    const card = button("", () => choose(head === chosen ? undefined : head));
    card.append(make("strong", "", `Head ${head + 1}`), ...bars);
    card.setAttribute("aria-pressed", String(head === chosen));
    return card;
  }));
  average.hidden = chosen === undefined;
  average.onclick = () => choose();
  if (focused >= 0) (list.children[focused] as HTMLElement).focus(); // Redrawing would lose the keyboard's place.
}
