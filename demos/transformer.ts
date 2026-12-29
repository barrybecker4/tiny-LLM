// Shows the transformer. Run "npm run transformer", or "npm run transformer 5" for different random choices.

import { Learner } from "../model/learner.ts";
import { createRandom } from "../model/random.ts";
import { writeStory, type Story } from "../model/stories.ts";
import { Transformer } from "../model/transformer.ts";
import { decode, encode, END, WORDS } from "../model/words.ts";
import { answer, chancesAfter, likeliest, rollDice, writeOn } from "../model/writer.ts";
import { averageSurprise } from "../support/guesser.ts";
import { practiceSameTexts, shortestClue, wrongGuesses } from "../support/memorizing.ts";
import { attentionOfLastWord } from "../support/placefinder.ts";

const seed = Number(process.argv[2] ?? 1);
if (!Number.isInteger(seed)) throw new Error("The seed must be a whole number, such as 5.");
const random = createRandom(seed);
const model = new Transformer(random);

const count = (grids: { values: Float64Array }[]) => grids.reduce((total, grid) => total + grid.values.length, 0);
const row = (name: string, amount: number) =>
  console.log(`  ${name.padEnd(44)}${amount.toLocaleString("en-US").padStart(8)}`);
console.log("\n1. What is inside?\n\n  The model is nothing but adjustable numbers, all random at first:\n");
row(`a meaning for each of the ${WORDS.length} words`, count([model.meanings]));
row("a marker for each position in a text", count([model.positions]));
model.layers.forEach((layer, i) => {
  const attention = count([...layer.heads.flatMap((head) => head.grids), layer.combine]);
  row(`layer ${i + 1}: attention, to look back`, attention);
  row(`layer ${i + 1}: a small network, to process it`, count(layer.grids) - attention);
});
row("turning the result into scores", count([model.toScores]));
row("total", count(model.grids));

const question = "Ann went to the park. Where is Ann?";
const chances = chancesAfter(model, encode(question));
const [highest, lowest, even] = [Math.max(...chances), Math.min(...chances), 1 / WORDS.length].map(percent);
console.log(`
2. What does it know before any practice?

  Nothing. Asked "${question}", it gives its favorite word a chance of
  ${highest} and its least favorite ${lowest}. Guessing evenly would give each word ${even}.
  When it writes, it produces this:

  ${writeOn(model, "Ann", rollDice(random)).split(" ").slice(0, 16).join(" ")} ...

3. How does attention look back?

  This attention head was set by hand, not learned. Its question marks look for places. Here is how much
  attention the question mark pays to each word so far, itself included:
`);
showAttention("Ann took the ball to the kitchen. Where is Ann?");
console.log("\n  It found the place. Now Ann moves:\n");
showAttention("Ann took the ball to the kitchen. Ann went to the park. Where is Ann?");
console.log(`
  It found both places, but it can't tell which came last. Attention sees a pile of words, not a line of
  them. That is why the model adds a marker for each position to the word's meaning. Most of its heads also
  let older words fade, because in a story the latest news is what counts.

  The real model has ${model.layers.flatMap((layer) => layer.heads).length} heads. Nobody tells them what to look for. They have to find that out by learning.

4. Can it learn?

  A first exam for any new model: can it learn ten stories by heart? If not, something is broken.
  This takes about 15 seconds.
`);
const stories = Array.from({ length: 10 }, () => writeStory(random, "practice"));
const texts = stories.map((story) => encode(`${story.text} ${story.question} ${story.answer} ${END}`));
const guesses = texts.reduce((total, text) => total + text.length - 1, 0);
const learner = new Learner(model.grids);
console.log("  times read    average surprise    right next words");
let rounds = 0;
for (const goal of [0, 10, 25, 50, 75, 100]) {
  practiceSameTexts(model, learner, texts, goal - rounds);
  rounds = goal;
  const right = guesses - wrongGuesses(model, texts).length;
  console.log(`  ${String(rounds).padStart(10)}${averageSurprise(model, texts).toFixed(3).padStart(20)}`
    + `${`${right} of ${guesses}`.padStart(20)}`);
}
const unseen = Array.from({ length: 300 }, () => writeStory(random, "test"));
const clue = decode(shortestClue(texts[0], texts));
console.log(`
  A next word counts as right if it really follows in any of the ten stories that begin the same way.

  Given only "${clue}", it now writes:

  ${writeOn(model, clue, likeliest)}

5. Does it understand?

  Questions answered correctly about the ten stories it memorized:  ${percent(shareCorrect(stories))}
  Questions answered correctly about 300 stories it has never seen: ${percent(shareCorrect(unseen))}

  Remembering is not understanding. To answer questions about new stories, it needs to practice on so many
  different ones that learning them by heart no longer works. To do that, run: npm run train
`);

function showAttention(text: string): void {
  for (const { word, share } of attentionOfLastWord(text)) {
    console.log(`  ${word.padEnd(10)}${percent(share).padStart(6)}  ${"#".repeat(Math.round(share * 40))}`);
  }
}

function shareCorrect(stories: Story[]): number {
  return stories.filter((story) => answer(model, story.text, story.question) === story.answer).length / stories.length;
}

function percent(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}
