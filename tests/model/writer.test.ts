import assert from "node:assert/strict";
import { test } from "node:test";
import { createRandom } from "../../model/random.ts";
import { LONGEST_TEXT, Transformer } from "../../model/transformer.ts";
import { encode, END } from "../../model/words.ts";
import { chancesAfter, likeliest, rollDice, writeOn } from "../../model/writer.ts";

const untrained = new Transformer(createRandom(1));

test("a next-word prediction needs at least one starting word", () => {
  assert.throws(() => chancesAfter(untrained, []), /at least one word/);
  assert.throws(() => writeOn(untrained, "  ", likeliest), /at least one word/);
});

test("words are picked by their chances", () => {
  const chances = new Float64Array([0.1, 0.6, 0.3]);
  assert.equal(likeliest(chances), 1);
  const roll = rollDice(createRandom(6));
  const counts = [0, 0, 0];
  for (let i = 0; i < 10_000; i++) counts[roll(chances)]++;
  counts.forEach((count, i) => assert.ok(Math.abs(count / 10_000 - chances[i]) < 0.02, `${counts}`));
});

test("writing keeps the start, stops in time, and is repeatable", () => {
  const write = (seed: number) => writeOn(untrained, "Ann went to", rollDice(createRandom(seed)));
  for (let seed = 1; seed <= 5; seed++) {
    const text = write(seed);
    assert.ok(text.startsWith("Ann went to "));
    assert.ok(text.endsWith(END) || encode(text).length === LONGEST_TEXT);
    assert.equal(text.split(END).length - 1, text.endsWith(END) ? 1 : 0);
  }
  assert.equal(write(1), write(1));
  assert.notEqual(write(1), write(2));
});
