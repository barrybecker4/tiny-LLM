// Shows the learning engine. Run "npm run learning", or "npm run learning 5" for different random choices.

import { Grid } from "../model/grid.ts";
import { multiply, surprise } from "../model/operations.ts";
import { createRandom, type Random } from "../model/random.ts";
import { WORDS } from "../model/words.ts";
import { averageSurprise, Guesser, lowestPossibleSurprise, writeTexts } from "../support/guesser.ts";
import { biggestDisagreement, CHECKS } from "../support/slopes.ts";

const seed = Number(process.argv[2] ?? 1);
if (!Number.isInteger(seed)) throw new Error("The seed must be a whole number, such as 5.");
const random = createRandom(seed);

console.log(`
1. Which way should we nudge a number?

  Here is a tiny calculation: two inputs, multiplied by a grid of adjustable numbers, give three scores.
  The right answer is the first one. The mistake is how surprised the calculation is by that answer.
  Working backward gives every adjustable number a slope. The slope predicts what a nudge will do:
`);
const input = Grid.random(random, 1, 2, 1);
const adjustable = Grid.random(random, 2, 3, 1);
const mistake = () => surprise(multiply(input, adjustable), [0]);
const before = mistake();
before.findSlopes();
console.log(`  The mistake is ${before.values[0].toFixed(5)}. Now raise one number at a time by 0.01:\n`);
console.log("  number     slope    predicted change    real change");
adjustable.values.forEach((value, i) => {
  adjustable.values[i] = value + 0.01;
  const change = mistake().values[0] - before.values[0];
  adjustable.values[i] = value;
  const slope = adjustable.slopes[i];
  console.log("  " + signed(value, 3) + signed(slope, 3).padStart(10) + signed(slope * 0.01, 5).padStart(20)
    + signed(change, 5).padStart(15));
});
console.log(`
  Where the slope is positive, raising the number makes the mistake bigger, so we should lower it.
  Learning is just that, repeated: nudge every number in the direction that shrinks the mistake.

2. Can we trust the slopes?

  For every operation, the biggest gap between a predicted slope and one measured with a tiny nudge:
`);
for (const [name, checks] of Object.entries(CHECKS)) {
  console.log(`  ${name.padEnd(12)} ${Math.max(...checks.map(biggestDisagreement)).toFixed(10)}`);
}

console.log(`
3. Can something learn with it?

  This guesser sees one word and guesses the next. It starts out knowing nothing. The score is its
  average surprise on 1,000 test stories, so lower is better.
`);
const guesser = new Guesser(random);
const testing = writeTexts(random, "test", 1000);
const report = (practiced: number) =>
  console.log(`  after ${String(practiced).padStart(5)} practice stories: ${averageSurprise(guesser, testing).toFixed(3)}`);
report(0);
let practiced = 0;
for (const goal of [10, 100, 1000, 5000]) {
  for (const text of writeTexts(random, "practice", goal - practiced)) guesser.practice(text, 0.02);
  practiced = goal;
  report(practiced);
}
console.log(`
  Guessing evenly among all ${WORDS.length} words would score ${Math.log(WORDS.length).toFixed(3)}. The best possible score
  for anything that sees only one word is ${lowestPossibleSurprise(testing).toFixed(3)}.

  What it learned to expect next:
`);
for (const word of ["went", "the", "Ann", "?"]) {
  const top = guesser.guessesAfter(word).slice(0, 4).map((guess) => `${guess.word} ${Math.round(guess.chance * 100)}%`);
  console.log(`  after "${word}"`.padEnd(16) + top.join(", "));
}
console.log(`
  It writes something like this:

  ${ramble(guesser, random, 40)}

  It has picked up which words can sit side by side, but it can't follow a story. After "?" it makes the
  same guesses whatever happened before. To answer, a model has to look back. That is what the transformer
  adds. To see it, run: npm run transformer
`);

/** Writes one word at a time, choosing each by the chances the guesser gives after the word before it. */
function ramble(guesser: Guesser, random: Random, length: number): string {
  const words = ["Ann"];
  while (words.length < length) {
    let remaining = random();
    const next = guesser.guessesAfter(words.at(-1)!).find((guess) => (remaining -= guess.chance) < 0);
    words.push(next?.word ?? ".");
  }
  return words.join(" ").replace(/ ([.?])/g, "$1");
}

function signed(number: number, digits: number): string {
  return (number < 0 ? "" : "+") + number.toFixed(digits);
}
