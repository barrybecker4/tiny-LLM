// Draws what every head of a layer looks at, each on a tiny copy of the story.

import { WORDS } from "../model/words.ts";
import { button, find, make, percent } from "./page.ts";
import { sentencesOf } from "./story.ts";
import { inkFor, mostSeen, sharesOfHead, type Thought } from "./thought.ts";

const list = find("heads");
const title = find("heads-title");

/** `choose` is called with a head's number, or with undefined to go back to all of them. */
export function drawHeads(thought: Thought, choose: (head?: number) => void): void {
  const { words, recording, from, layer, head: chosen } = thought;
  list.parentElement!.hidden = layer === 0;
  if (layer === 0) return;
  title.textContent = `The ${recording.attention[layer - 1].length} heads of layer ${layer}`;
  const focused = [...list.children].indexOf(document.activeElement!);
  list.replaceChildren(...recording.attention[layer - 1].map((_, head) => {
    const shares = sharesOfHead(thought, head);
    const story = make("span", "mini", ...sentencesOf(words).map((sentence) => make("div", "", ...sentence.map((i) => {
      const word = make("i", i === from ? "from" : i > from ? "later" : "");
      word.style.setProperty("--length", String(WORDS[words[i]].length));
      word.style.setProperty("--ink-amount", String(inkFor(shares[i])));
      return word;
    }))));
    const [most] = mostSeen(shares, 1);
    const target = most === from ? "itself" : `“${WORDS[words[most]]}”`;
    const card = button("", () => choose(head === chosen ? undefined : head));
    card.append(make("strong", "", `Head ${head + 1}`), story,
      make("small", "", `Looks most at ${target}, ${percent(shares[most])}`));
    card.setAttribute("aria-pressed", String(head === chosen));
    return card;
  }));
  if (focused >= 0) (list.children[focused] as HTMLElement).focus(); // Redrawing would lose the keyboard's place.
}
