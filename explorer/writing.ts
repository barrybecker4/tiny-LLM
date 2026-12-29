// Lets a model write a text on the page, one piece at a time, so that you can watch how it does it.

import { createRandom } from "../model/random.ts";
import { LONGEST_TEXT, type Transformer } from "../model/transformer.ts";
import { decode, encode, END, WORDS } from "../model/words.ts";
import { chancesAfter, rollDice } from "../model/writer.ts";
import { button, make } from "./page.ts";

/** How many pieces of a text we show before we ask if you want to see the rest. */
export const FIRST_PIECES = 32;
const MILLISECONDS_PER_PIECE = 90;

/** What each part of the page is showing now, so that an older text stops when a new one starts. */
const current = new WeakMap<HTMLElement, symbol>();

/** Stops the text that is being written here, if there is one, and clears it away. */
export function stopWriting(place: HTMLElement): void {
  current.delete(place);
  place.replaceChildren();
}

/** Continues "Ann" in this part of the page. The same seed always gives the same text. */
export async function writeInto(place: HTMLElement, model: Transformer, seed: number): Promise<void> {
  const turn = Symbol();
  current.set(place, turn);
  const words = encode("Ann");
  const choose = rollDice(createRandom(seed));
  const text = make("p", "written");
  const caption = make("p", "hint");
  caption.role = "status"; // A screen reader reads the caption aloud, but not every single piece.
  place.replaceChildren(text, caption);

  const isDone = () => words.length === LONGEST_TEXT || WORDS[words.at(-1)!] === END;
  const writeUntil = async (length: number, milliseconds: number) => {
    drawPieces(text, words, true);
    while (words.length < length && !isDone()) {
      await new Promise((resolve) => setTimeout(resolve, milliseconds));
      if (current.get(place) !== turn) return; // Another text has taken its place.
      words.push(choose(chancesAfter(model, words)));
      drawPieces(text, words, true);
    }
    drawPieces(text, words, false);
    caption.textContent = isDone() ? "This is the whole text. " : `Showing the first ${words.length} tokens of a longer text. `;
    if (!isDone()) caption.append(rest);
  };
  const rest = button("Show the rest", () => {
    caption.textContent = "";
    writeUntil(LONGEST_TEXT, 0);
  });
  await writeUntil(FIRST_PIECES, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : MILLISECONDS_PER_PIECE);
}

/** Draws the text so far. While the model is writing, its newest piece stands out. */
function drawPieces(text: HTMLElement, words: readonly number[], isWriting: boolean): void {
  const shown = WORDS[words.at(-1)!] === END ? words.slice(0, -1) : words;
  if (!isWriting) return void text.replaceChildren(decode(shown));
  const before = decode(shown.slice(0, -1));
  const newest = decode(shown).slice(before.length).trimStart();
  const gap = before && !/^[.?]/.test(newest) ? " " : "";
  text.replaceChildren(before + gap, make("mark", "", newest));
}
