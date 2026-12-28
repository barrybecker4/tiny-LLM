import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, test } from "node:test";
import { openTrained, readMilestones, TRAINED } from "../demos/trained.ts";
import { createRandom } from "../model/random.ts";
import { scoreModel } from "../model/scorecard.ts";
import { openSnapshot, takeSnapshot, unload } from "../model/snapshot.ts";
import { QUESTION_KINDS, QUESTIONS_PER_LESSON, setOf, writeLesson, writeStory } from "../model/stories.ts";
import { Team } from "../model/team.ts";
import { stepSizeAt, train, USUAL_PLAN, writeExercise } from "../model/training.ts";
import { Transformer, USUAL_SHAPE, type Shape } from "../model/transformer.ts";
import { decode, WORDS } from "../model/words.ts";
import { answer } from "../model/writer.ts";
import { answerFromText, findMistake } from "./checker.ts";
import { averageSurprise, writeTexts } from "./guesser.ts";

const SMALL: Shape = { size: 16, layers: 2, heads: 4, detectors: 16, fades: [1, 0] };

test("every lesson is a possible practice story with six questions and right answers", () => {
  const random = createRandom(1);
  for (let i = 0; i < 5000; i++) {
    const { text, questions } = writeLesson(random);
    assert.equal(setOf(text), "practice");
    assert.equal(findMistake(text), undefined, text);
    assert.equal(questions.length, QUESTIONS_PER_LESSON);
    for (const { question, answer } of questions) assert.equal(answerFromText(text, question), answer);
  }
});

test("in an exercise, exactly the answers count extra", () => {
  const { words, importance } = writeExercise(createRandom(1));
  assert.equal(words.length, importance.length);
  const important = words.filter((_, i) => importance[i] > 1);
  const answers = words.filter((_, i) => i > 0 && WORDS[words[i - 1]] === "?");
  assert.equal(answers.length, QUESTIONS_PER_LESSON);
  assert.equal(decode(important), decode(answers));
});

test("steps start small, reach full size, and shrink to almost nothing", () => {
  const nudges = USUAL_PLAN.stories / USUAL_PLAN.storiesPerNudge;
  const sizes = Array.from({ length: nudges }, (_, nudge) => stepSizeAt(nudge, USUAL_PLAN));
  assert.ok(sizes[0] < USUAL_PLAN.stepSize / 100 && sizes.at(-1)! < USUAL_PLAN.stepSize / 100);
  assert.ok(Math.max(...sizes) > USUAL_PLAN.stepSize * 0.95 && Math.max(...sizes) <= USUAL_PLAN.stepSize);
  assert.ok(sizes.every((size) => size > 0));
});

test("a team of helpers finds the same slopes as working alone", async () => {
  const random = createRandom(1);
  const model = new Transformer(random, SMALL);
  const exercises = Array.from({ length: 4 }, () => writeExercise(random));
  const team = new Team(4);
  after(() => team.goHome());
  const together = await team.study(model, exercises);
  let surprise = 0;
  for (const { words, importance } of exercises) {
    const mistake = model.surpriseAt(words, importance);
    mistake.findSlopes();
    surprise += mistake.values[0];
  }
  const alone = unload(model, "slopes");
  assert.ok(Math.abs(together.surprise - surprise) < 1e-9);
  assert.ok(alone.some((slope) => Math.abs(slope) > 1e-3));
  alone.forEach((slope, i) => assert.ok(Math.abs(slope - together.slopes[i]) < 1e-9));
});

test("training makes the model less surprised by new stories, and is repeatable", async () => {
  const plan = { ...USUAL_PLAN, stories: 1200, stepSize: 0.01, warmUp: 10 };
  const run = async () => {
    const random = createRandom(1);
    const model = new Transformer(random, SMALL);
    let practiced = 0;
    for await (const progress of train(model, random, plan)) practiced = progress.practiced;
    assert.equal(practiced, plan.stories);
    return model;
  };
  const [model, again] = await Promise.all([run(), run()]);
  assert.deepEqual(unload(model), unload(again));
  // Unlike in the memorizing exam, these are test stories. It has learned something that holds for all stories.
  const texts = writeTexts(createRandom(2), "test", 200);
  const learned = averageSurprise(model, texts);
  assert.ok(learned < 0.5 * Math.log(WORDS.length), `${learned}`);
});

test("a model opened from a snapshot is the same model", () => {
  const model = new Transformer(createRandom(1), SMALL);
  const copy = openSnapshot(JSON.parse(JSON.stringify(takeSnapshot(model, 0))));
  assert.deepEqual(copy.shape, model.shape);
  const [before, after] = [unload(model), unload(copy)];
  before.forEach((number, i) => assert.ok(Math.abs(number - after[i]) < 1e-7));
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

// This is what decides whether the whole model is good enough.
test("the trained model gets at least 95% right on every kind of question, on new stories", {
  skip: !existsSync(new URL("milestones.json", TRAINED)) && "there is no trained model yet: npm run train",
}, () => {
  assert.equal(readMilestones().at(-1)!.practiced, USUAL_PLAN.stories);
  const model = openTrained();
  assert.deepEqual(model.shape, USUAL_SHAPE);
  const random = createRandom(3);
  const scores = scoreModel(model, Array.from({ length: 1500 }, () => writeStory(random, "test")));
  for (const kind of QUESTION_KINDS) assert.ok(scores[kind] >= 0.95, `${kind}: ${scores[kind]}`);
});
