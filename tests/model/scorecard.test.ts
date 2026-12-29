import assert from "node:assert/strict";
import { test } from "node:test";
import { createRandom } from "../../model/random.ts";
import { scoreModel } from "../../model/scorecard.ts";
import { writeStory } from "../../model/stories.ts";
import { Transformer } from "../../model/transformer.ts";
import { answer } from "../../model/writer.ts";
import { SMALL } from "./fixtures.ts";

test("a scorecard needs examples of every question kind", () => {
  const random = createRandom(1);
  const model = new Transformer(random, SMALL);
  assert.throws(() => scoreModel(model, []), /No stories/);
  assert.throws(() => scoreModel(model, [writeStory(random, "test")]), /No stories/);
});

test("the scorecard counts right answers for each kind of question", () => {
  const random = createRandom(1);
  const model = new Transformer(random, SMALL);
  const stories = Array.from({ length: 60 }, () => writeStory(random, "test"));
  // If we change each right answer to whatever the model says, it must score 100%.
  const agreeing = stories.map((story) => ({ ...story, answer: answer(model, story.text, story.question) }));
  assert.deepEqual(Object.values(scoreModel(model, agreeing)), [1, 1, 1]);
  const spoiled = agreeing.map((story) => (story.kind === "who has thing" ? { ...story, answer: "nobody" } : story));
  assert.deepEqual(scoreModel(model, spoiled), { "where is person": 1, "who has thing": 0, "where is thing": 1 });
});
