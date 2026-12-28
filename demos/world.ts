// Shows the tiny world. Run "npm run world", or "npm run world 5" for a different set of stories.

import { createRandom } from "../model/random.ts";
import { QUESTION_KINDS, writeStory } from "../model/stories.ts";
import { encode, WORDS } from "../model/words.ts";
import { score, SHORTCUTS } from "../tests/shortcuts.ts";

const seed = Number(process.argv[2] ?? 1);
if (!Number.isInteger(seed)) throw new Error("The seed must be a whole number, such as 5.");
const random = createRandom(seed);

console.log(`\nThree stories (seed ${seed})\n`);
for (let i = 0; i < 3; i++) {
  const { text, question, answer } = writeStory(random, "practice");
  console.log(`  ${text}\n  ${question} ${answer}\n`);
}

const { text } = writeStory(random, "practice");
const firstSentence = text.slice(0, text.indexOf(".") + 1);
console.log(`What the model sees (it knows ${WORDS.length} words, each with its own number)\n`);
console.log(`  ${firstSentence}\n  ${encode(firstSentence).join(" ")}\n`);

const stories = Array.from({ length: 10_000 }, () => writeStory(random, "test"));
console.log("How often lazy shortcuts get the right answer, on 10,000 test stories\n");
console.log(["", ...QUESTION_KINDS].map((title, i) => (i ? title.padStart(17) : title.padEnd(50))).join(""));
for (const [name, shortcut] of Object.entries(SHORTCUTS)) {
  const scores = QUESTION_KINDS.map((kind) => score(shortcut, stories.filter((story) => story.kind === kind)));
  console.log("  " + name.padEnd(48) + scores.map((s) => `${Math.round(s * 100)}%`.padStart(17)).join(""));
}
console.log();
