import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { openTrained, TRAINED } from "../../demos/trained.ts";
import { NOTABLE } from "../../explorer/findings.ts";
import { fileFor } from "../../explorer/serve.ts";
import { check, fixCapitals, questionsAbout, splitQuestion, unknownWords } from "../../explorer/text.ts";
import { bestGuesses, settlesAt, shares, type Thought } from "../../explorer/thought.ts";
import { createRandom } from "../../model/random.ts";
import { record } from "../../model/recorder.ts";
import { writeStory } from "../../model/stories.ts";
import { Transformer } from "../../model/transformer.ts";
import { encode, WORDS } from "../../model/words.ts";
import { answer, chancesAfter } from "../../model/writer.ts";
import { openSession, savePlace, saveText } from "../../explorer/session.ts";
import { answerFromText, findMistake } from "../../support/checker.ts";

const noModel = !existsSync(new URL("milestones.json", TRAINED)) && "there is no trained model yet: npm run train";

function thinkAbout(model: Transformer, text: string): Thought {
  const words = encode(text);
  return { words, recording: record(model, words), from: words.length - 1, layer: model.layers.length };
}

test("the explorer gives the same answers as the command line, on test stories", { skip: noModel }, () => {
  const model = openTrained();
  const random = createRandom(7);
  for (let i = 0; i < 150; i++) {
    const { text, question } = writeStory(random, "test");
    const thought = thinkAbout(model, `${text} ${question}`);
    const [best] = bestGuesses(thought, thought.layer, 1);
    assert.equal(best.word, answer(model, text, question));
    assert.equal(best.chance, Math.max(...chancesAfter(model, thought.words)));
  }
});

test("attention always adds up to 100%, and never goes to later words", () => {
  const model = new Transformer(createRandom(1));
  const thought = thinkAbout(model, "Ann took the ball to the kitchen. Where is Ann?");
  for (let from = 0; from < thought.words.length; from++) {
    for (let layer = 1; layer <= model.layers.length; layer++) {
      for (const head of [undefined, 0, 7]) {
        const all = shares({ ...thought, from, layer, head });
        assert.ok(Math.abs(all.reduce((total, share) => total + share) - 1) < 1e-9);
        assert.ok(all.slice(from + 1).every((share) => share === 0));
      }
    }
  }
  assert.ok(shares({ ...thought, layer: 0 }).every((share) => share === 0));
});

test("the answer keeps the lead from the layer where it settles", { skip: noModel }, () => {
  const model = openTrained();
  const random = createRandom(8);
  for (let i = 0; i < 30; i++) {
    const { text, question } = writeStory(random, "test");
    const thought = thinkAbout(model, `${text} ${question}`);
    const best = (layer: number) => bestGuesses(thought, layer, 1)[0].word;
    const settled = settlesAt(thought);
    for (let layer = settled; layer <= thought.layer; layer++) assert.equal(best(layer), best(thought.layer));
    if (settled > 0) assert.notEqual(best(settled - 1), best(thought.layer));
  }
});

test("typed text is checked and forgiven where possible", () => {
  assert.equal(fixCapitals("ann WENT to The park. where is ann?"), "Ann went to the park. Where is Ann?");
  assert.deepEqual(unknownWords("Suzie took the cane, to Suzie."), ["Suzie", "cane", ","]);
  assert.deepEqual(splitQuestion("Ann went to the park. Where is Ann?"), { story: "Ann went to the park.", question: "Where is Ann?" });
  assert.deepEqual(splitQuestion("Ann went to the park."), { story: "Ann went to the park.", question: "" });
  assert.deepEqual(check("Ann went to the park. Where is Ann?"), { answer: "park" });
  assert.ok("problem" in check("Ann went to the park. Where is Zoe?"));
  assert.ok("problem" in check("Ann gave the ball to Bill. Where is the ball?"));
});

test("every suggested question has an answer", () => {
  const random = createRandom(9);
  for (let i = 0; i < 500; i++) {
    const { text } = writeStory(random, "test");
    assert.equal(findMistake(text), undefined);
    const questions = questionsAbout(text);
    assert.ok(questions.length > 0);
    for (const question of questions) assert.ok(WORDS.includes(answerFromText(text, question)));
  }
});

test("the browser gets everything the page needs, and nothing else", () => {
  const visited = new Set<string>();
  const visit = (path: string) => {
    if (visited.has(path)) return;
    visited.add(path);
    const file = fileFor(path);
    assert.ok(file, `${path} is missing`);
    const links = [...file.content.matchAll(/(?:from|import|src=|href=)\s*"([^":]+)"/g)].map(([, link]) => link);
    // Browsers don't have Node's own modules, such as node:fs.
    assert.doesNotMatch(file.content, /from "node:/, path);
    for (const link of links) visit(new URL(link, `http://localhost${path}`).pathname);
  };
  visit("/explorer/index.html"); // This page leads to the lesson, which links to all the others.
  assert.ok(visited.has("/model/transformer.ts") && visited.has("/explorer/style.css"));
  for (const page of ["lesson", "network", "learn", "surgery", "swap"]) assert.ok(visited.has(`/explorer/${page}.html`) && visited.has(`/explorer/${page}.ts`));
  assert.ok(visited.has("/support/checker.ts"));
  for (const path of ["/package.json", "/.git/config", "/model/../package.json", "/trained/missing.json", "/support/slopes.ts"]) {
    assert.equal(fileFor(path), undefined, path);
  }
});

const TABS = ["follow", "network", "learn", "surgery", "swap"];
const pageOf = (name: string) => readFileSync(new URL(`../../explorer/${name}.html`, import.meta.url), "utf8");

test("the legends give the right number of possible next words", () => {
  for (const page of ["follow", "lesson"]) assert.ok(pageOf(page).includes(`the 3 most likely of ${WORDS.length} possibilities`), page);
});

test("a mistake in a story comes with an explanation", () => {
  assert.deepEqual(check("Ann took the ball to the park. Ann took the ball to the garden. Where is the ball?"), {
    problem: "Look at “Ann took the ball to the garden.” Ann already took the ball. In this world, “took” can introduce each thing only once.",
  });
  assert.deepEqual(check("Kim went to the park. Ann took the ball to the kitchen. Where is Bill?"), { problem: "The story never says where Bill is." });
});

test("the lesson counts the model's tokens right", () => {
  const wordsOnly = WORDS.filter((word) => /^\w+$/.test(word)).length;
  assert.ok(pageOf("lesson").includes(`The model knows ${WORDS.length} tokens: ${wordsOnly} words, the period, the question mark, and <strong>end of text</strong>`));
});

test("the tour through the network names the head that it goes to", () => {
  const { layer, head } = NOTABLE.secondStep;
  assert.ok(pageOf("network").includes(`2. Layer ${layer + 1}, head ${head + 1}</button>`));
});

test("the website opens on the lesson", () => {
  assert.ok(pageOf("index").includes('<meta http-equiv="refresh" content="0; url=lesson.html">'));
});

test("the lesson and the network say where to look on a wide and on a narrow screen", () => {
  assert.ok(pageOf("lesson").includes('Read the story <span class="if-wide">on the right</span><span class="if-narrow">above</span>, and'));
  assert.ok(pageOf("network").includes('<span class="if-wide">beside</span><span class="if-narrow">above</span> the drawing'));
  // The words have to change at the width where the layout does.
  const style = readFileSync(new URL("../../explorer/style.css", import.meta.url), "utf8");
  const widthOf = (rule: string) => style.slice(0, style.indexOf(rule)).match(/@media \(max-width: \d+px\)/g)?.at(-1);
  assert.ok(style.includes(".if-wide { display: none; }"));
  for (const rule of ["#you-first .try { order: -1; }", ".side-column, .side-panel { display: contents; }"]) assert.equal(widthOf(rule), widthOf(".if-wide { display: none; }"));
});

test("a part that only one page styles doesn't share its name with another page", () => {
  // All pages use the same style sheet. The lesson's "compared" once got the style of another page's, and its text overlapped.
  const style = readFileSync(new URL("../../explorer/style.css", import.meta.url), "utf8");
  const idsOf = (page: string) => [...pageOf(page).matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
  const lesson = idsOf("lesson");
  const shared = TABS.flatMap(idsOf).filter((id) => lesson.includes(id) && new RegExp(`(?<!\\w)#${id}(?![\\w-])`).test(style));
  // These mean the same thing on the lesson and on the other pages.
  assert.deepEqual([...new Set(shared)].sort(), ["loading", "stages", "stale", "story"]);
});

test("every tab points newcomers to the lesson, gives them a task, and leads to the next tab", () => {
  const next = TABS.map((tab) => {
    const page = pageOf(tab);
    assert.match(page, /<p id="welcome"[^>]*>.*?<a href="lesson.html">/s, tab);
    assert.match(page, /<p><strong>This tab [^<]+<\/strong><\/p>/, tab);
    assert.equal(page.match(/<div class="try-this">.*?<\/div>/s)![0].split("<li>").length, 4, tab);
    return page.match(/<footer>.*?<a href="([^"]+)"/s)![1];
  });
  assert.deepEqual(next, [...TABS.slice(1), "lesson"].map((tab) => `${tab}.html`));
  const onward = pageOf("lesson").split("Go on exploring")[1];
  for (const tab of TABS) assert.ok(onward.includes(`<a href="${tab}.html">`), tab);
});

test("the story goes along from page to page, with the word and the layer that belong to it", () => {
  assert.deepEqual(openSession(), { place: {} }); // Without a place to save it, every page starts with the example.
  const saved = new Map<string, string>();
  Object.assign(globalThis, { sessionStorage: { getItem: (name: string) => saved.get(name) ?? null, setItem: (name: string, text: string) => saved.set(name, text) } });
  saveText("Ann went to the park. Where is Ann?");
  savePlace({ at: 4, layer: 3, head: 7 });
  saveText("Ann went to the park. Where is Ann?"); // The next page reads the same story.
  savePlace({ layer: 2, head: undefined });
  assert.deepEqual(openSession(), { text: "Ann went to the park. Where is Ann?", place: { at: 4, layer: 2 } });
  saveText("Bill went to the park. Where is Bill?");
  assert.deepEqual(openSession(), { text: "Bill went to the park. Where is Bill?", place: {} });
});
