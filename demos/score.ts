// Scores the trained model on stories it has never seen. Run "npm run train" first, then "npm run score",
// or "npm run score 5" for different stories.

import { createRandom } from "../model/random.ts";
import { scoreModel, type Scorecard } from "../model/scorecard.ts";
import { QUESTION_KINDS, writeStory, type StorySet } from "../model/stories.ts";
import { answer, rollDice, writeOn } from "../model/writer.ts";
import { answerFromText } from "../support/checker.ts";
import { score, SHORTCUTS } from "../support/shortcuts.ts";
import { openTrained, readMilestones } from "./trained.ts";

const seed = Number(process.argv[2] ?? 1000);
if (!Number.isInteger(seed)) throw new Error("The seed must be a whole number, such as 5.");
const random = createRandom(seed);
const milestones = readMilestones();
const model = openTrained();
const stories = (set: StorySet, count: number) => Array.from({ length: count }, () => writeStory(random, set));

console.log(`\n1. How it learned\n\n  Share of right answers on test stories, as it practiced:\n`);
printRow("stories read", QUESTION_KINDS);
for (const { practiced, scores } of milestones) printScores(practiced.toLocaleString("en-US"), scores);

console.log("\n2. The scorecard\n\n  This takes about a minute. 3,000 test stories, all new to the model:\n");
const testing = stories("test", 3000);
printRow("", QUESTION_KINDS);
printScores("the model", scoreModel(model, testing));
for (const [name, shortcut] of Object.entries(SHORTCUTS)) {
  printRow(name, QUESTION_KINDS.map((kind) => percent(score(shortcut, testing.filter((story) => story.kind === kind)))));
}

console.log(`
3. Did it memorize or understand?

  If it had learned its practice stories by heart, it would do much better on that kind than on test
  stories. These stories come from the practice side of the split, which it is allowed to learn from:
`);
printScores("practice side", scoreModel(model, stories("practice", 1500)));

console.log("\n4. What does it get wrong?\n");
const mistakes = testing.filter((story) => answer(model, story.text, story.question) !== story.answer);
for (const story of mistakes.slice(0, 3)) {
  console.log(`  ${story.text}\n  ${story.question} It says ${answer(model, story.text, story.question)}. Right: ${story.answer}\n`);
}

console.log(`5. Let it write\n\n  Given only "Ann", it makes up a story, asks itself questions, and answers them:\n`);
const written = writeOn(model, "Ann", rollDice(random)).replace(/ (?=Where|Who)/g, "\n  ");
console.log(`  ${written}\n`);
const text = written.split("\n")[0];
for (const [, question, said] of written.matchAll(/((?:Where|Who)[^?]*\?) (\w+)/g)) {
  console.log(`  ${question} It says ${said}. ${check(text, question, said)}`);
}
console.log();

function check(text: string, question: string, said: string): string {
  try {
    const right = answerFromText(text, question);
    return right === said ? "Right." : `Wrong, it is ${right}.`;
  } catch {
    return "The story doesn't say.";
  }
}

function printScores(title: string, scores: Scorecard): void {
  printRow(title, QUESTION_KINDS.map((kind) => percent(scores[kind])));
}

function printRow(title: string, cells: readonly string[]): void {
  console.log("  " + title.padEnd(48) + cells.map((cell) => cell.padStart(17)).join(""));
}

function percent(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}
