import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { openTrained, readMilestones, TRAINED } from "../../demos/trained.ts";
import { NOTABLE, type Findings } from "../../explorer/findings.ts";
import { isRightKind, judge } from "../../explorer/grammar.ts";
import { carriersAt, isPerson, replacements, swapWord } from "../../explorer/news.ts";
import { nameOf, partsOf, switchOff } from "../../explorer/parts.ts";
import { Grid } from "../../model/grid.ts";
import { createRandom } from "../../model/random.ts";
import { record } from "../../model/recorder.ts";
import { scoreModel } from "../../model/scorecard.ts";
import { unload } from "../../model/snapshot.ts";
import { writeStory } from "../../model/stories.ts";
import { Transformer } from "../../model/transformer.ts";
import { decode, encode, WORDS } from "../../model/words.ts";
import { findMistake } from "../../support/checker.ts";
import { score, SHORTCUTS } from "../../support/shortcuts.ts";

const noModel = !existsSync(new URL("milestones.json", TRAINED)) && "there is no trained model yet: npm run train";
const noFindings = !existsSync(new URL("findings.json", TRAINED)) && "there are no findings yet: npm run experiments";
const TEXT = "Ann took the ball to the kitchen. Ann gave the ball to Bill. Bill went to the garden. Where is the ball?";

function readFindings(): Findings {
  return JSON.parse(readFileSync(new URL("findings.json", TRAINED), "utf8"));
}

test("switching off a part gives the same scores as a model in which that part finds nothing", () => {
  const model = new Transformer(createRandom(1));
  const words = encode(TEXT);
  const before = unload(model);
  for (const part of partsOf(model)) {
    const patient = switchOff(model, [part]);
    // Here we break the same part in another way: instead of turning its numbers into 0, we replace what it does.
    const broken = switchOff(model, []);
    if (part.kind === "head") broken.layers[part.layer].heads[part.head].lookBack = (rows) => new Grid(rows.rows, 8);
    else if (part.kind === "network") broken.layers[part.layer].eagerness.values.fill(-1e9); // No detector ever fires.
    else broken.positions.values.fill(0);
    assert.deepEqual(patient.scoresFor(words).values, broken.scoresFor(words).values, nameOf(part));
    assert.notDeepEqual(patient.scoresFor(words).values, model.scoresFor(words).values, nameOf(part));
  }
  assert.deepEqual(unload(model), before); // The original is unharmed.
  assert.deepEqual(switchOff(model, []).scoresFor(words).values, model.scoresFor(words).values);
});

test("news starts at the changed name, ends at the question mark, and never travels backward", { skip: noModel }, () => {
  const model = openTrained();
  const words = encode(TEXT);
  const at = words.lastIndexOf(encode("Bill")[0]);
  const swap = swapWord(model, words, at, encode("Ann")[0]);
  assert.equal(decode([swap.answers.before]), "garden");
  assert.equal(decode([swap.answers.after]), "kitchen");
  const carried = swap.stages.after.map((_, stage) => carriersAt(swap, stage));
  const only = (position: number) => words.map((_, i) => (i === position ? 1 : 0));
  assert.deepEqual([...carried[0]], only(at));
  assert.deepEqual([...carried.at(-1)!], only(words.length - 1));
  for (const shares of carried) assert.ok(shares.slice(0, at).every((share) => share === 0));
  // The words before the change see nothing of it.
  swap.stages.before.forEach(({ values, columns }, stage) => {
    assert.deepEqual(values.slice(0, at * columns), swap.stages.after[stage].values.slice(0, at * columns));
  });
});

test("every offered replacement leaves a story that could really happen", () => {
  const random = createRandom(5);
  for (let i = 0; i < 100; i++) {
    const { text, question } = writeStory(random, "test");
    const words = encode(`${text} ${question}`);
    words.forEach((word, at) => {
      const options = replacements(words, at);
      if (!isPerson(word)) assert.deepEqual(options, []);
      for (const option of options) {
        assert.ok(isPerson(option.word) && option.word !== word);
        assert.equal(findMistake(decode(words.with(at, option.word)).replace(/[^.]*\?$/, "")), undefined);
      }
    });
  }
});

test("proper sentences are recognized, and answers are kept apart from them", () => {
  assert.deepEqual(judge("Ann went to the park. Ann took the to. Where is Ann? park Who has the? cup <end>"), [
    { text: "Ann went to the park.", proper: true },
    { text: "Ann took the to.", proper: false },
    { text: "Where is Ann?", proper: true, answer: "park" },
    { text: "Who has the?", proper: false, answer: "cup" },
  ]);
  assert.deepEqual(judge("Ann garden ball <end>"), [{ text: "Ann garden ball", proper: false }]);
  const random = createRandom(6);
  for (let i = 0; i < 500; i++) {
    const { text, question, kind, answer } = writeStory(random, "practice");
    assert.ok(judge(`${text} ${question} ${answer}`).every(({ proper }) => proper));
    assert.ok(isRightKind(kind, answer));
    assert.ok(!isRightKind(kind, "ball") && WORDS.includes(answer));
  }
});

// The pages state these conclusions in words, so they had better be true.
test("the findings support what the pages say about them", { skip: noFindings }, () => {
  const { file, learning, surgery, news } = readFindings();
  assert.equal(file, readMilestones().at(-1)!.file, "The trained model has changed. Run: npm run experiments");

  const after = (practiced: number) => learning.snapshots.find((snapshot) => snapshot.practiced === practiced)!;
  assert.equal(after(0).proper, 0);
  assert.ok(after(2000).proper < 0.5 && after(2000).rightKind > 0.95);
  assert.ok(after(5000).proper > 0.8 && Object.values(after(5000).right).every((share) => share < 0.5));
  assert.ok(after(40_000).right["where is person"] > 0.85 && after(40_000).right["where is thing"] < 0.6);
  // The page says that a simple trick finds an object about as often as that model.
  const random = createRandom(8);
  const stories = Array.from({ length: 6000 }, () => writeStory(random, "test")).filter(({ kind }) => kind === "where is thing");
  const trick = score(SHORTCUTS["say the last one mentioned alongside the subject"], stories);
  assert.ok(Math.abs(trick - after(40_000).right["where is thing"]) < 0.04, String(trick));
  assert.ok(after(80_000).right["who has thing"] > 0.95 && after(80_000).right["where is thing"] < 0.7);
  assert.ok(after(120_000).right["where is thing"] > 0.85);
  for (const practiced of [240_000, 300_000]) assert.ok(Object.values(after(practiced).right).every((share) => share >= 0.97));

  const without = ({ layer, head }: { layer: number; head: number }) =>
    surgery.parts.find(({ part }) => part.kind === "head" && part.layer === layer && part.head === head)!;
  const { whoWentWhere, secondStep, onlyLooks, misleading } = NOTABLE;
  // These hold for both kinds of surgery.
  for (const right of [without(whoWentWhere).right, surgery.gentle.whoWentWhere]) {
    assert.ok(right["where is person"] < 0.6 && right["where is thing"] < 0.6 && right["who has thing"] > 0.9);
  }
  for (const right of [without(secondStep).right, surgery.gentle.secondStep]) {
    assert.ok(right["where is person"] > 0.97 && right["who has thing"] > 0.97 && right["where is thing"] < 0.85);
  }
  for (const right of [without(onlyLooks).right, surgery.gentle.onlyLooks]) assert.ok(Object.values(right).every((share) => share > 0.94));
  assert.equal(without(onlyLooks).looksAtAnswer, Math.max(...surgery.parts.map(({ looksAtAnswer }) => looksAtAnswer)));
  // This one depends on how we switch it off.
  assert.ok(without(misleading).right["who has thing"] < 0.4 && surgery.gentle.misleading["who has thing"] > 0.9);
  assert.ok(surgery.gentle.misleading["where is thing"] < 0.2);

  const { "where is person": person, "who has thing": holder, "where is thing": thing } = news.carried;
  assert.ok(person["the place in its sentence"][1] > 0.9 && person["the question mark"][2] > 0.9);
  assert.ok(holder["“to” in its sentence"][1] > 0.9 && holder["the question mark"][2] > 0.85);
  assert.ok(thing["the place in its sentence"][2] > 0.7 && thing["the question mark"][2] < 0.1 && thing["the question mark"][3] > 0.9);
});

test("the findings about the most important head can be repeated on other stories", { skip: noFindings }, () => {
  const model = openTrained();
  const { layer, head } = NOTABLE.whoWentWhere;
  const random = createRandom(11);
  const stories = Array.from({ length: 240 }, () => writeStory(random, "test"));
  const scores = scoreModel(switchOff(model, [NOTABLE.whoWentWhere]), stories);
  assert.ok(scores["where is person"] < 0.65 && scores["who has thing"] > 0.85, JSON.stringify(scores));

  // At the end of a "went" sentence, it looks back at the person who went.
  const shares = stories.flatMap(({ text }) => {
    const words = encode(text);
    const { values } = record(model, words).attention[layer][head];
    return words.flatMap((word, i) => (WORDS[word] === "went" ? [values[(i + 3) * words.length + i - 1]] : []));
  });
  assert.ok(shares.reduce((total, share) => total + share) / shares.length > 0.9);
});
