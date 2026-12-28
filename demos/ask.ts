// Asks the trained model your own question. For example:
// npm run ask "Ann took the ball to the kitchen. Ann gave the ball to Bill. Bill went to the garden. Where is the ball?"

import { encode, WORDS } from "../model/words.ts";
import { PEOPLE, PLACES, THINGS } from "../model/world.ts";
import { chancesAfter } from "../model/writer.ts";
import { openTrained } from "./trained.ts";

const text = process.argv.slice(2).join(" ");
const unknown = findUnknownWords(text);
if (unknown.length > 0) {
  explain(`The model doesn't know ${unknown.map((word) => `"${word}"`).join(", ")}.

  Its whole world is ${WORDS.length} words and marks, and each has its own number. A word without a number can't go in
  at all, so the model never gets the chance to guess what it means. Capital letters matter too.
  These are the words you can use:

  People:  ${PEOPLE.join(", ")}
  Places:  ${PLACES.join(", ")}
  Things:  ${THINGS.join(", ")}
  Others:  ${WORDS.filter((word) => /^\w+$/.test(word) && !isName(word)).join(", ")}`);
} else if (!text.endsWith("?")) {
  explain('Give it a story and a question in quotes, such as "Ann went to the park. Where is Ann?"');
} else {
  const chances = chancesAfter(openTrained(), encode(text));
  const best = WORDS.map((word, i) => ({ word, chance: chances[i] })).sort((a, b) => b.chance - a.chance).slice(0, 3);
  console.log(`\n  ${text} ${best[0].word}\n`);
  for (const { word, chance } of best) {
    console.log(`  ${word.padEnd(10)}${(chance * 100).toFixed(1).padStart(6)}%  ${"#".repeat(Math.round(chance * 40))}`);
  }
  console.log();
}

/** The words and marks in a text that the model has no number for, each listed once. */
function findUnknownWords(text: string): string[] {
  return [...new Set(text.match(/\w+|[^\w\s]/g))].filter((word) => !WORDS.includes(word));
}

function isName(word: string): boolean {
  return ([...PEOPLE, ...PLACES, ...THINGS] as string[]).includes(word);
}

/** Says what went wrong in plain words, and marks the run as failed. */
function explain(problem: string): void {
  console.error(`\n  ${problem}\n`);
  process.exitCode = 1;
}
