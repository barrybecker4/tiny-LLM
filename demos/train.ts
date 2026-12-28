// Trains the model, scores it along the way, and saves snapshots. Run "npm run train", then wait a while.
// The same program always trains exactly the same model.

import { mkdirSync, writeFileSync } from "node:fs";
import { createRandom } from "../model/random.ts";
import { scoreModel } from "../model/scorecard.ts";
import { takeSnapshot } from "../model/snapshot.ts";
import { QUESTION_KINDS, writeStory } from "../model/stories.ts";
import { train, USUAL_PLAN, type Plan } from "../model/training.ts";
import { Transformer } from "../model/transformer.ts";
import { TRAINED, type Milestone } from "./trained.ts";

// "npm run train 5000" is a quick try-out with fewer stories. It is saved in its own folder.
const stories = Number(process.argv[2] ?? USUAL_PLAN.stories);
if (!Number.isInteger(stories) || stories < 1) throw new Error("The number of stories must be a whole number, such as 5000.");
const plan: Plan = { ...USUAL_PLAN, stories };
const folder = stories === USUAL_PLAN.stories ? TRAINED : new URL("../trained-quick/", import.meta.url);
mkdirSync(folder, { recursive: true });

/** Snapshots are close together at first, because that is when the model changes the most. */
const SNAPSHOTS = [500, 1000, 2000, 5000, 10_000, 20_000, 40_000, 80_000, 120_000, 160_000, 240_000];

const random = createRandom(1);
const model = new Transformer(random);
const examRandom = createRandom(2);
const exam = Array.from({ length: 600 }, () => writeStory(examRandom, "test"));
const milestones: Milestone[] = [];
const start = performance.now();

console.log(`\nTraining on ${plan.stories.toLocaleString("en-US")} new stories. The scores are for ${exam.length} test stories it never practices on.\n`);
console.log("  stories read   minutes   surprise" + QUESTION_KINDS.map((kind) => kind.padStart(18)).join(""));
reachMilestone(0, null);

let total = 0;
let count = 0;
let next = 0;
for await (const { practiced, surprise } of train(model, random, plan)) {
  total += surprise;
  count++;
  const finished = practiced >= plan.stories;
  if (!finished && practiced < (SNAPSHOTS[next] ?? Infinity)) continue;
  reachMilestone(practiced, total / count);
  [total, count] = [0, 0];
  while (SNAPSHOTS[next] <= practiced) next++;
}
console.log(`\nDone. The snapshots are in ${folder.pathname}. To see the full scorecard, run: npm run score\n`);

function reachMilestone(practiced: number, surprise: number | null): void {
  const file = `after-${String(practiced).padStart(6, "0")}.json`;
  const minutes = (performance.now() - start) / 60_000;
  const scores = scoreModel(model, exam);
  milestones.push({ file, practiced, minutes: Number(minutes.toFixed(1)), surprise, scores });
  writeFileSync(new URL(file, folder), JSON.stringify(takeSnapshot(model, practiced)));
  writeFileSync(new URL("milestones.json", folder), JSON.stringify(milestones, null, 2) + "\n");
  console.log(practiced.toLocaleString("en-US").padStart(14) + minutes.toFixed(1).padStart(10)
    + (surprise?.toFixed(3) ?? "").padStart(11)
    + QUESTION_KINDS.map((kind) => `${(scores[kind] * 100).toFixed(0)}%`.padStart(18)).join(""));
}
