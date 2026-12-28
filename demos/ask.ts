// Asks the trained model your own question. For example:
// npm run ask "Ann took the ball to the kitchen. Ann gave the ball to Bill. Bill went to the garden. Where is the ball?"

import { chancesAfter } from "../model/writer.ts";
import { encode, WORDS } from "../model/words.ts";
import { openTrained } from "./trained.ts";

const text = process.argv.slice(2).join(" ");
if (!text.endsWith("?")) throw new Error('Give a story and a question in quotes, such as "Ann went to the park. Where is Ann?"');
const chances = chancesAfter(openTrained(), encode(text));
const best = WORDS.map((word, i) => ({ word, chance: chances[i] })).sort((a, b) => b.chance - a.chance).slice(0, 3);
console.log(`\n  ${text} ${best[0].word}\n`);
for (const { word, chance } of best) {
  console.log(`  ${word.padEnd(10)}${(chance * 100).toFixed(1).padStart(6)}%  ${"#".repeat(Math.round(chance * 40))}`);
}
console.log();
