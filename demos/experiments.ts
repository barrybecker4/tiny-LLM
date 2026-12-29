// Runs the experiments of the explorer on many stories, and saves what we found for its pages to show.
// Run "npm run experiments" again whenever the trained model changes. It takes about 10 minutes on 4 cores.
// To measure only one of them again: npm run experiments learning (or surgery, news, or handover)

import { readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { COLLECTOR, NOTABLE, roleOf, ROLES, STOPS, type Findings, type PerKind, type Role, type Stop } from "../explorer/findings.ts";
import { isRightKind, judge } from "../explorer/grammar.ts";
import { carriersAt, isPerson, replacements, swapWord } from "../explorer/news.ts";
import { partsOf, repeatAverage, switchOff } from "../explorer/parts.ts";
import { createRandom, pick, type Random } from "../model/random.ts";
import { record } from "../model/recorder.ts";
import { QUESTION_KINDS, writeStory, type QuestionKind } from "../model/stories.ts";
import { decode, encode, WORDS } from "../model/words.ts";
import { PEOPLE } from "../model/world.ts";
import { answer, likeliest, rollDice, writeOn } from "../model/writer.ts";
import { openTrained, readMilestones, TRAINED } from "./trained.ts";

const SHARES = 24; // The work is cut into equal shares, so that several processor cores can help.
const PER_SHARE = { texts: 2, stories: 25, operations: 50, swaps: 8, handovers: 6 };

/** Everything we measure is counted under a name. That makes it easy to add up what the helpers found. */
type Tally = Record<string, number>;
const count = (tally: Tally, name: string, amount: number | boolean = 1) => (tally[name] = (tally[name] ?? 0) + Number(amount));

const milestones = readMilestones();
const LABS = { learning: watchItLearn, surgery: doSurgery, news: followNews, handover: followHandover };

/** 1. How well does each snapshot write, and does it know what kind of word the answer must be? */
function watchItLearn(random: Random, tally: Tally): void {
  const stories = Array.from({ length: PER_SHARE.stories }, () => writeStory(random, "test"));
  for (const milestone of milestones) {
    const model = openTrained(milestone);
    const name = milestone.practiced;
    for (let i = 0; i < PER_SHARE.texts; i++) {
      for (const { proper } of judge(writeOn(model, pick(random, PEOPLE), rollDice(random)))) {
        count(tally, `${name} sentences`);
        count(tally, `${name} proper`, proper);
      }
    }
    for (const { text, question, kind } of stories) count(tally, `${name} right kind`, isRightKind(kind, answer(model, text, question)));
  }
}

/** 2. How many answers are still right when we switch off one part? */
function doSurgery(random: Random, tally: Tally): void {
  const model = openTrained();
  const examples = Array.from({ length: 50 }, () => writeStory(random, "practice")).map(({ text, question }) => encode(`${text} ${question}`));
  const operated = [
    ...partsOf(model).map((part, p) => ({ name: String(p), part, patient: switchOff(model, [part]) })),
    ...Object.entries(NOTABLE).map(([name, part]) => ({ name, part, patient: repeatAverage(model, part, examples) })),
  ];
  for (let i = 0; i < PER_SHARE.operations; i++) {
    const kind = QUESTION_KINDS[i % QUESTION_KINDS.length];
    let story = writeStory(random, "test");
    while (story.kind !== kind) story = writeStory(random, "test");
    const words = encode(`${story.text} ${story.question}`);
    const right = WORDS.indexOf(story.answer);
    const stages = model.stages(words);
    const { attention } = record(model, words);
    count(tally, kind);
    count(tally, `whole ${kind}`, answer(model, story.text, story.question) === story.answer);
    operated.forEach(({ name, part, patient }) => {
      // The layers before the missing part do what they always do, so we can start from there.
      const start = part.kind === "order" ? 0 : part.layer;
      let rows = part.kind === "order" ? patient.stages(words)[0] : stages[start];
      for (const layer of patient.layers.slice(start)) rows = layer.process(rows);
      count(tally, `${name} ${kind}`, likeliest(patient.score(rows).values.slice(-WORDS.length)) === right);
      if (part.kind !== "head") return;
      const last = attention[part.layer][part.head].values.slice(-words.length);
      count(tally, `${name} looks`, last.reduce((sum, share, j) => sum + (words[j] === right ? share : 0), 0));
    });
  }
}

/** 3. When a changed name changes the answer, which words carry the news at each stage? */
function followNews(random: Random, tally: Tally): void {
  const model = openTrained();
  for (let done = 0; done < PER_SHARE.swaps * QUESTION_KINDS.length;) {
    const story = writeStory(random, "test");
    if (story.kind !== QUESTION_KINDS[done % QUESTION_KINDS.length]) continue;
    const words = encode(`${story.text} ${story.question}`);
    // We change who did something. That is always the first word of a sentence.
    const starts = words.flatMap((word, i) => (i < encode(story.text).length && (i === 0 || WORDS[words[i - 1]] === ".") ? [i] : []));
    const at = pick(random, starts);
    const cast = words.filter(isPerson);
    const options = replacements(words, at).filter(({ word, answer }) => cast.includes(word) && answer !== story.answer);
    if (options.length === 0) continue;
    const chosen = pick(random, options);
    const swap = swapWord(model, words, at, chosen.word);
    // If the model gets either story wrong, there is no right path to follow.
    if (decode([swap.answers.before]) !== story.answer || decode([swap.answers.after]) !== chosen.answer) continue;
    swap.stages.after.forEach((_, stage) => carriersAt(swap, stage).forEach((share, i) => {
      count(tally, `${story.kind} ${roleOf(words, at, i)} ${stage}`, share);
    }));
    done++;
  }
}

/**
 * 4. The same for the hardest case: a thing is handed over, and then carried off. We change who receives it, so the
 * news is about who has the thing. Which words carry that news until the model says where the thing is?
 */
function followHandover(random: Random, tally: Tally): void {
  const model = openTrained();
  const isMove = (word: number) => ["went", "took"].includes(WORDS[word]);
  for (let done = 0; done < PER_SHARE.handovers;) {
    const story = writeStory(random, "test");
    if (story.kind !== "where is thing") continue;
    const words = encode(`${story.text} ${story.question}`);
    const thing = words.at(-2)!;
    const at = words.findLastIndex((_, i) => WORDS[words[i - 4]] === "gave" && words[i - 2] === thing);
    const leaves = words.findLastIndex((word, i) => at >= 0 && i > at && word === words[at] && isMove(words[i + 1]));
    if (leaves < 0) continue;
    const place = words.indexOf(encode(".")[0], leaves) - 1;
    const options = replacements(words, at).filter(({ answer }) => answer !== story.answer);
    if (options.length === 0) continue;
    const chosen = pick(random, options);
    const swap = swapWord(model, words, at, chosen.word);
    if (decode([swap.answers.before]) !== story.answer || decode([swap.answers.after]) !== chosen.answer) continue;
    const stopOf = (i: number): Stop => (i === at ? STOPS[0] : i === place ? STOPS[1] : i === words.length - 1 ? STOPS[3] : STOPS[2]);
    swap.stages.after.forEach((_, stage) => carriersAt(swap, stage).forEach((share, i) => count(tally, `${stopOf(i)} ${stage}`, share)));
    count(tally, "looks back", record(model, words).attention[COLLECTOR.layer][COLLECTOR.head].values[place * words.length + at]);
    done++;
  }
}

/** Shares the work of one experiment among some helpers, and adds up what they found. */
async function measure(lab: keyof typeof LABS): Promise<Tally> {
  const total: Tally = {};
  let next = 0;
  const helper = async () => {
    while (next < SHARES) {
      const worker = new Worker(new URL(import.meta.url), { workerData: { lab, seed: 5000 + next++ } });
      const found = await new Promise<Tally>((resolve, reject) => worker.once("message", resolve).once("error", reject));
      for (const [name, amount] of Object.entries(found)) count(total, name, amount);
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, availableParallelism()) }, helper));
  return total;
}

function perKind<T>(measure: (kind: QuestionKind) => T): PerKind<T> {
  return Object.fromEntries(QUESTION_KINDS.map((kind) => [kind, measure(kind)])) as PerKind<T>;
}

/** Turns the counts of each experiment into findings. */
const SUMMARIES: { [Lab in keyof typeof LABS]: (tally: Tally) => Findings[Lab] } = {
  learning: (tally) => {
    const [texts, stories] = [SHARES * PER_SHARE.texts, SHARES * PER_SHARE.stories];
    const snapshots = milestones.map(({ practiced, scores }) => ({
      practiced,
      proper: round(tally[`${practiced} proper`] / tally[`${practiced} sentences`]),
      rightKind: round(tally[`${practiced} right kind`] / stories),
      right: perKind((kind) => round(scores[kind])), // We scored these during training.
    }));
    return { snapshots, texts, stories };
  },
  surgery: (tally) => {
    const right = (name: string) => perKind((kind) => round(tally[`${name} ${kind}`] / tally[kind]));
    const stories = SHARES * PER_SHARE.operations;
    const parts = partsOf(openTrained()).map((part, p) => ({ part, right: right(String(p)), looksAtAnswer: round((tally[`${p} looks`] ?? 0) / stories) }));
    const gentle = Object.fromEntries(Object.keys(NOTABLE).map((name) => [name, right(name)])) as Findings["surgery"]["gentle"];
    return { whole: right("whole"), parts, gentle, stories };
  },
  news: (tally) => {
    const swaps = SHARES * PER_SHARE.swaps;
    const stages = [...openTrained().layers.keys(), openTrained().layers.length];
    const carried = perKind((kind) => Object.fromEntries(ROLES.map((role) => [
      role, stages.map((stage) => round((tally[`${kind} ${role} ${stage}`] ?? 0) / swaps)),
    ])) as Record<Role, number[]>);
    return { carried, swaps };
  },
  handover: (tally) => {
    const swaps = SHARES * PER_SHARE.handovers;
    const stages = [...openTrained().layers.keys(), openTrained().layers.length];
    const carried = Object.fromEntries(STOPS.map((stop) => [stop, stages.map((stage) => round((tally[`${stop} ${stage}`] ?? 0) / swaps))])) as Record<Stop, number[]>;
    return { carried, looksBack: round(tally["looks back"] / swaps), swaps };
  },
};

function round(share: number): number {
  return Math.round(share * 1000) / 1000;
}

if (isMainThread) {
  const only = process.argv[2] as keyof typeof LABS | undefined;
  if (only && !(only in LABS)) throw new Error(`There is no experiment called "${only}". Choose from: ${Object.keys(LABS).join(", ")}.`);
  const saved = new URL("findings.json", TRAINED);
  const findings: Findings = only ? JSON.parse(readFileSync(saved, "utf8")) : {};
  const { file } = milestones.at(-1)!;
  if (only && findings.file !== file) throw new Error("The trained model has changed, so measure everything again: npm run experiments");
  findings.file = file;
  for (const lab of only ? [only] : (["learning", "surgery", "news", "handover"] as const)) {
    console.log(`  Measuring: ${lab}. This takes a few minutes.`);
    Object.assign(findings, { [lab]: SUMMARIES[lab](await measure(lab)) });
  }
  writeFileSync(saved, JSON.stringify(findings, null, 1) + "\n");
  console.log("  Saved what we found in trained/findings.json. To see it: npm run explore");
} else {
  const { lab, seed } = workerData as { lab: keyof typeof LABS; seed: number };
  const tally: Tally = {};
  LABS[lab](createRandom(seed), tally);
  parentPort!.postMessage(tally);
}
