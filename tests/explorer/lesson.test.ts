import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { openTrained, readMilestones, TRAINED } from "../../demos/trained.ts";
import { buildSite, linksIn } from "../../explorer/build.ts";
import { findCode } from "../../explorer/excerpt.ts";
import { COLLECTOR, NOTABLE, type Findings } from "../../explorer/findings.ts";
import { carriersAt, swapWord } from "../../explorer/news.ts";
import { freshNotes, writeUp } from "../../explorer/notes.ts";
import { switchOff } from "../../explorer/parts.ts";
import { bestGuesses, mostSeen, shares, sharesOfHead, type Thought } from "../../explorer/thought.ts";
import { Learner } from "../../model/learner.ts";
import { record } from "../../model/recorder.ts";
import { USUAL_PLAN } from "../../model/training.ts";
import { decode, encode } from "../../model/words.ts";
import { PEOPLE } from "../../model/world.ts";
import { answer, chancesAfter } from "../../model/writer.ts";

const PROJECT = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, PROJECT), "utf8");
const noModel = !existsSync(new URL("milestones.json", TRAINED)) && "there is no trained model yet: npm run train";
const STORY = "Ann took the ball to the kitchen. Ann gave the ball to Bill. Bill went to the garden.";
const QUESTION = "Where is the ball?";

test("every page links to the code of the model and to the code behind it, and every link leads to a whole piece of code", () => {
  for (const page of readdirSync(new URL("explorer/", PROJECT)).filter((name) => name.endsWith(".html") && name !== "index.html")) { // That one only leads to the lesson.
    assert.ok(read(`explorer/${page}`).includes('href="https://github.com/barrybecker4/tiny-LLM/tree/master/model"'), page);
    const links = [...read(`explorer/${page}`).matchAll(/class="code" href="[^"]+\/blob\/master\/([^"#]+)#([^"]+)"/g)];
    assert.ok(links.length > 0, `${page} shows no code`);
    for (const [, file, name] of links) {
      const source = read(file);
      const code = findCode(source, name);
      assert.ok(code, `${page}: there is no ${name} in ${file}`);
      const text = code.lines.join("\n");
      assert.ok(text.includes(name.split(".").at(-1)!) && code.lines.length < 60);
      assert.equal(text.split("{").length, text.split("}").length, `${name} is cut off`);
      const indent = name.includes(".") ? "  " : "";
      assert.equal(source.split("\n")[code.first - 1], indent + code.lines[0]);
      assert.equal(source.split("\n")[code.last - 1], indent + code.lines.at(-1));
    }
  }
  assert.equal(findCode(read("model/transformer.ts"), "Head.missing"), undefined);
});

test("the website has every file it needs, and no code that a browser can't read", { skip: noModel }, () => {
  const site = buildSite();
  for (const [name, content] of site) {
    if (name.startsWith("source/")) continue;
    assert.ok(!name.endsWith(".ts"), name);
    if (name.endsWith(".js")) assert.doesNotMatch(content, /(from|import)\s*"[^"]+\.ts"/, name);
    for (const link of linksIn(content)) {
      const path = new URL(link, `http://localhost/${name}`).pathname.slice(1);
      assert.ok(site.has(path), `${name} needs ${path}`);
    }
  }
  for (const name of ["index.html", "lesson.html", "explorer/lesson.js", "trained/findings.json", "source/model/transformer.ts.txt"]) assert.ok(site.has(name), name);
  for (const { file } of readMilestones()) assert.ok(site.has(`trained/${file}`));
});

test("the lesson takes about 30 minutes, and every question in it has one right answer and a response to each", () => {
  const lesson = read("explorer/lesson.html");
  const minutes = [...lesson.matchAll(/data-minutes="(\d+)"/g)].map(([, count]) => Number(count));
  assert.equal(minutes.reduce((total, count) => total + count), 30);
  const questions = lesson.split(/<div class="quiz[^>]*>/).slice(1).map((rest) => rest.slice(0, rest.indexOf("</div>")));
  assert.ok(questions.length >= 8);
  for (const question of questions) {
    assert.equal(question.split("data-right").length, 2, question);
    assert.equal(question.split('class="why"').length, question.split("<button").length, question);
  }
});

test("the lesson says what a click on the story does, wherever its words can be clicked", () => {
  const steps = read("explorer/lesson.html").split('<section class="step"').slice(1);
  const clickable = steps.filter((step) => /class="slot" data-clicks="Click any word[^"]+"/.test(step)).map((step) => step.match(/id="([^"]+)"/)![1]);
  assert.deepEqual(clickable, ["numbers", "next-word", "look-back"]);
});

test("every feature that students match to a model fits one of the choices, and has a reason", () => {
  const features = [...read("explorer/lesson.html").matchAll(/<li data-fits="(\w+)"><strong>.+?<\/strong>\s*<p>.+?<\/p><\/li>/gs)].map(([, fits]) => fits);
  assert.deepEqual([...new Set(features)].sort(), ["both", "large", "tiny"]);
  assert.equal(features.length, read("explorer/lesson.html").split("data-fits=\"").length - 1);
});

test("a student's notes can be copied as text, even if they skipped things", () => {
  const steps = new Map([["one", "First step"], ["two", "Second step"]]);
  const notes = freshNotes("one");
  assert.ok(writeUp(notes, steps).includes("(nothing yet)"));
  const text = writeUp({ ...notes, started: 0, finished: 32 * 60_000, explanation: "It looks back.", answers: { one: { text: "It will change" }, two: { text: "Bill", right: true } } }, steps);
  assert.ok(text.includes("It looks back.") && text.includes("- Second step: Bill (right)") && text.includes("32 minutes"));
  assert.ok(text.includes("- First step: It will change (prediction)"));
  assert.ok(!writeUp(notes, steps).includes("First step"));
});

/** One element of a page, found by its class. */
const pieceOf = (page: string, tag: string, name: string) => page.match(new RegExp(`<${tag} class="${name}">.*?</${tag}>`, "s"))![0];

test("the lesson and Watch it learn explain training in the same words", () => {
  const [lesson, learn] = ["explorer/lesson.html", "explorer/learn.html"].map(read);
  for (const [tag, name] of [["ol", "training"], ["table", "counts one-nudge"]]) assert.equal(pieceOf(learn, tag, name), pieceOf(lesson, tag, name));
});

// The lesson states all of this in words, so it had better be true.
test("the lesson tells the truth about its story", { skip: noModel }, () => {
  assert.ok(read("explorer/lesson.ts").includes(STORY) && read("explorer/lesson.ts").includes(QUESTION));
  const model = openTrained();
  const words = encode(`${STORY} ${QUESTION}`);
  const last = words.length - 1;
  const place = (word: string) => words.indexOf(encode(word)[0]);
  const recording = record(model, words);
  const thoughtAt = (from: number, layer = 4): Thought => ({ words, recording, from, layer });

  // Guess the next word
  const chanceAfter = (at: number) => bestGuesses(thoughtAt(at), 4, 1)[0].chance;
  assert.ok(chanceAfter(place("went")) > 0.99 && chanceAfter(place("Ann")) < 0.6 && chanceAfter(place("kitchen") - 1) < 0.2);
  // The same three words, but the model uses everything before them, too.
  const guessesAfter = (text: string, count: number) => bestGuesses(thoughtAt(encode(text).length - 1), 4, count);
  const [afterTook, afterGave] = ["Ann took the ball to", "Ann took the ball to the kitchen. Ann gave the ball to"];
  assert.ok(`${STORY} ${QUESTION}`.startsWith(afterTook) && STORY.startsWith(afterGave));
  assert.ok(guessesAfter(afterTook, 1)[0].word === "the" && guessesAfter(afterTook, 1)[0].chance > 0.99);
  assert.ok(guessesAfter(afterGave, 5).every(({ word }) => PEOPLE.includes(word as (typeof PEOPLE)[number])));
  for (const [, phrase] of read("explorer/lesson.html").matchAll(/data-after="([^"]+)"/g)) {
    assert.ok(decode(words).includes(phrase), `The story never says "${phrase}"`);
  }

  // Practice
  const young = (practiced: number) => {
    const copy = openTrained(readMilestones().find((milestone) => milestone.practiced === practiced)!);
    return ["Where is Bill?", "Who has the ball?", QUESTION].map((question) => answer(copy, STORY, question));
  };
  assert.deepEqual(young(5000), ["kitchen", "Ann", "kitchen"]);
  assert.deepEqual(young(40_000), ["garden", "Bill", "kitchen"]);
  assert.deepEqual(young(300_000), ["garden", "Bill", "garden"]);

  const { learning } = JSON.parse(read("trained/findings.json")) as Findings;
  const { proper } = learning.snapshots.find(({ practiced }) => practiced === 5000)!;
  assert.ok(read("explorer/lesson.html").includes(`<span data-number="proper">${Math.round(proper * 100)}%</span>`));

  // One adjustment, on only this story and its answer
  const copy = openTrained(readMilestones().find(({ practiced }) => practiced === 5000)!);
  const [gardenWord] = encode("garden");
  const measure = () => [copy.meanings.values[gardenWord * copy.shape.size + 2].toFixed(3), `${Math.round(chancesAfter(copy, words)[gardenWord] * 100)}%`];
  const before = measure();
  const untouched = copy.grids.map(({ values }) => values.slice());
  copy.surpriseAt([...words, gardenWord], [...words.map(() => 0), 1]).findSlopes();
  new Learner(copy.grids).nudge(USUAL_PLAN.stepSize);
  const after = measure();
  const changed = copy.grids.flatMap(({ values }, i) => [...values].map((value, j) => value !== untouched[i][j]));
  assert.ok(changed.filter(Boolean).length > 0.8 * changed.length, "Most of the numbers should move");
  const table = pieceOf(read("explorer/lesson.html"), "table", "counts one-nudge");
  before.forEach((value, i) => assert.ok(table.includes(`<td>${value}</td><td>${after[i]}</td>`), `${value} became ${after[i]}`));

  // Words look back
  const looks = (from: number, { layer, head }: { layer: number; head: number }) => {
    const shares = sharesOfHead(thoughtAt(from, layer + 1), head);
    const [most] = mostSeen(shares, 1);
    return { most, share: shares[most] };
  };
  const [firstBill, secondBill] = [place("Bill"), words.lastIndexOf(encode("Bill")[0])];
  assert.equal(looks(place("garden"), NOTABLE.whoWentWhere).most, secondBill);
  assert.equal(looks(place("kitchen"), NOTABLE.whoWentWhere).most, 0);
  assert.equal(looks(place("garden"), COLLECTOR).most, firstBill);
  assert.equal(looks(place("kitchen"), COLLECTOR).most, place("took"));

  // Layer by layer
  const answers = [0, 1, 2, 3, 4].map((layer) => bestGuesses(thoughtAt(last), layer, 1)[0].word);
  assert.deepEqual(answers, ["kitchen", "kitchen", "kitchen", "garden", "garden"]);
  // The average of all 8 heads in layer 3 gives "garden" much less than some of the heads do.
  assert.equal(Math.round(shares(thoughtAt(last, 3))[place("garden")] * 100), 37);
  assert.ok(read("explorer/lesson.html").includes("“garden” (about 37%)") && read("explorer/lesson.html").includes("you saw only 37%"));

  // Change the story
  const swap = swapWord(model, words, secondBill, encode("Ann")[0]);
  assert.equal(decode([swap.answers.after]), "kitchen");
  const carriers = swap.stages.after.map((_, stage) => mostSeen(carriersAt(swap, stage), 1)[0]);
  assert.deepEqual(carriers, [secondBill, place("garden"), place("garden"), last, last]);

  // Test the clue
  const [onlyLooks, secondStep] = [NOTABLE.onlyLooks, NOTABLE.secondStep].map((part) => ({
    ...looks(last, part), answer: answer(switchOff(model, [part]), STORY, QUESTION),
  }));
  assert.ok(onlyLooks.most === place("garden") && secondStep.most === place("garden") && onlyLooks.share > secondStep.share);
  assert.ok(read("explorer/surgery.ts").includes(`it is ${Math.round(onlyLooks.share * 100)}% for the example story`));
  assert.equal(onlyLooks.answer, "garden");
  assert.equal(secondStep.answer, "kitchen");
});

test("on many stories, a place finds out what was brought there before the question mark does", { skip: noModel }, () => {
  const { handover } = JSON.parse(read("trained/findings.json")) as Findings;
  assert.ok(handover.carried["the place they go to"][2] > 0.9 && handover.carried["the question mark"][2] < 0.05);
  assert.ok(handover.carried["the question mark"][3] > 0.9 && handover.looksBack > 0.8);
});
