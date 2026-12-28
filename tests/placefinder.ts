// An attention head whose numbers were chosen by hand instead of learned, so that we know exactly what it
// is looking for: a question mark looks for places. It is not part of our model. It shows how a head works.

import { Grid } from "../model/grid.ts";
import { createRandom } from "../model/random.ts";
import { Head } from "../model/transformer.ts";
import { encode, WORDS } from "../model/words.ts";
import { PLACES } from "../model/world.ts";

const head = new Head(createRandom(1), 2, 1);
// Each word is described by just two numbers: is it a place, and is it a question mark?
head.toQuery.values.set([0, 5]); // Only a question mark is looking for something.
head.toKey.values.set([1, 0]); // Only a place has something to offer.

/** How much of its attention the last word of a text pays to each word. */
export function attentionOfLastWord(text: string): { word: string; share: number }[] {
  const words = encode(text).map((number) => WORDS[number]);
  const rows = new Grid(words.length, 2);
  const places: readonly string[] = PLACES;
  rows.values.set(words.flatMap((word) => [places.includes(word) ? 1 : 0, word === "?" ? 1 : 0]));
  const shares = head.attention(rows).values.slice(-words.length);
  return words.map((word, i) => ({ word, share: shares[i] }));
}
