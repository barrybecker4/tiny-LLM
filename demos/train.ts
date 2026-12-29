// Trains the model, scores it along the way, and saves snapshots.
//
//   npm run train                 trains a new model from nothing. It always gives exactly the same model.
//   npm run train 5000            a quick try-out with fewer stories, saved in its own folder
//   npm run train more            continues from the saved model, with 100,000 more stories
//   npm run train more 20000      the same, with as many stories as you like

import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRandom } from "../model/random.ts";
import { scoreModel } from "../model/scorecard.ts";
import { takeSnapshot } from "../model/snapshot.ts";
import { QUESTION_KINDS, writeStory } from "../model/stories.ts";
import { train, USUAL_PLAN, type Plan } from "../model/training.ts";
import { Transformer } from "../model/transformer.ts";
import { openTrained, readMilestones, TRAINED, type Milestone } from "./trained.ts";

const more = process.argv[2] === "more";
const stories = Number(process.argv[more ? 3 : 2] ?? (more ? 100_000 : USUAL_PLAN.stories));
if (!Number.isInteger(stories) || stories < 1) throw new Error("The number of stories must be a whole number, such as 5000.");

/** Snapshots of a new model are close together at first, because that is when it changes the most. */
const SNAPSHOTS = more
  ? Array.from({ length: 1000 }, (_, i) => (i + 1) * 20_000)
  : [500, 1000, 2000, 5000, 10_000, 20_000, 40_000, 80_000, 120_000, 160_000, 240_000];

// A new model only replaces the saved one when it is finished, so stopping halfway loses nothing.
const quick = !more && stories !== USUAL_PLAN.stories;
const folder = more ? TRAINED : new URL(quick ? "../trained-quick/" : "../trained-unfinished/", import.meta.url);
if (!more) rmSync(folder, { recursive: true, force: true });

const milestones: Milestone[] = more ? readMilestones() : [];
const before = { practiced: milestones.at(-1)?.practiced ?? 0, minutes: milestones.at(-1)?.minutes ?? 0 };
// A different seed avoids replaying the same sequence of stories.
const random = createRandom(1 + before.practiced);
const model = more ? openTrained() : new Transformer(random);
// A trained model needs fine-tuning, not big changes, so it takes smaller steps.
const plan: Plan = { ...USUAL_PLAN, stories, stepSize: more ? USUAL_PLAN.stepSize / 3 : USUAL_PLAN.stepSize };
mkdirSync(folder, { recursive: true });

const examRandom = createRandom(2);
const exam = Array.from({ length: 600 }, () => writeStory(examRandom, "test"));
console.log(`\n${more ? "Continuing" : "Training"} on ${stories.toLocaleString("en-US")} practice stories. `
  + `The scores are for ${exam.length} test stories it never practices on.\n`);
console.log("  stories read   minutes   surprise" + QUESTION_KINDS.map((kind) => kind.padStart(18)).join(""));
if (more) printMilestone(milestones.at(-1)!);
const start = performance.now();
if (!more) reachMilestone(0, null);

let total = 0;
let previous = 0;
let lastMilestone = 0;
let next = 0;
for await (const { practiced, surprise } of train(model, random, plan)) {
  total += surprise * (practiced - previous);
  previous = practiced;
  if (practiced < plan.stories && practiced < (SNAPSHOTS[next] ?? Infinity)) continue;
  reachMilestone(practiced, total / (practiced - lastMilestone));
  lastMilestone = practiced;
  total = 0;
  while (SNAPSHOTS[next] <= practiced) next++;
}
if (!more && !quick) {
  if (existsSync(TRAINED)) rmSync(TRAINED, { recursive: true });
  renameSync(folder, TRAINED);
}
console.log(`\nDone. The model is saved in ${quick ? "trained-quick" : "trained"}/.${quick ? "" : " To see the full scorecard, run: npm run score"}\n`);

/** Scores the model, and saves it. The last milestone in the list is the one that other programs open. */
function reachMilestone(practiced: number, surprise: number | null): void {
  const all = before.practiced + practiced;
  const milestone: Milestone = {
    file: `after-${String(all).padStart(6, "0")}.json`,
    practiced: all,
    minutes: Number((before.minutes + (performance.now() - start) / 60_000).toFixed(1)),
    surprise,
    scores: scoreModel(model, exam),
  };
  milestones.push(milestone);
  writeFileSync(new URL(milestone.file, folder), JSON.stringify(takeSnapshot(model, all)));
  writeFileSync(new URL("milestones.json", folder), JSON.stringify(milestones, null, 2) + "\n");
  printMilestone(milestone);
}

function printMilestone({ practiced, minutes, surprise, scores }: Milestone): void {
  console.log(practiced.toLocaleString("en-US").padStart(14) + minutes.toFixed(1).padStart(10)
    + (surprise?.toFixed(3) ?? "").padStart(11)
    + QUESTION_KINDS.map((kind) => `${(scores[kind] * 100).toFixed(1)}%`.padStart(18)).join(""));
}
