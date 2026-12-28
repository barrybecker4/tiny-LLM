// Where trained models are kept, and how to open them. Every program that needs one uses this.

import { existsSync, readFileSync } from "node:fs";
import type { Scorecard } from "../model/scorecard.ts";
import { openSnapshot } from "../model/snapshot.ts";
import type { Transformer } from "../model/transformer.ts";

export const TRAINED = new URL("../trained/", import.meta.url);

/** A moment during training when we scored the model and saved a snapshot of it. */
export interface Milestone {
  file: string;
  practiced: number;
  minutes: number;
  /** Average surprise since the last milestone. There is none before training starts. */
  surprise: number | null;
  scores: Scorecard;
}

export function readMilestones(folder = TRAINED): Milestone[] {
  const file = new URL("milestones.json", folder);
  if (!existsSync(file)) throw new Error("There is no trained model yet. To make one, run: npm run train");
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Opens the model as it was at the end of training, or at an earlier milestone. */
export function openTrained(milestone = readMilestones().at(-1)!, folder = TRAINED): Transformer {
  return openSnapshot(JSON.parse(readFileSync(new URL(milestone.file, folder), "utf8")));
}
