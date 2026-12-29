// Fetches the trained model, its earlier snapshots, and what our experiments found.

import { openSnapshot } from "../model/snapshot.ts";
import type { Transformer } from "../model/transformer.ts";
import type { Findings } from "./findings.ts";
import { find } from "./page.ts";

export interface Milestone {
  file: string;
  practiced: number;
}

async function fetchFile(file: string) {
  const response = await fetch(new URL(`../trained/${file}`, import.meta.url));
  if (!response.ok) throw new Error(`Could not load ${file}.`);
  return response.json();
}

/** Every moment during training when we saved the model, from first to last. */
export function fetchMilestones(): Promise<Milestone[]> {
  return fetchFile("milestones.json");
}

/** Opens the finished model, or an earlier snapshot of it. */
export async function fetchModel(milestone?: Milestone): Promise<Transformer> {
  const { file } = milestone ?? (await fetchMilestones()).at(-1)!;
  return openSnapshot(await fetchFile(file));
}

/** The findings, or undefined if they are missing or were measured on another model than the one we use now. */
export async function fetchFindings(): Promise<Findings | undefined> {
  const latest = (await fetchMilestones()).at(-1)!.file;
  const findings: Findings | undefined = await fetchFile("findings.json").catch(() => undefined);
  if (findings?.file === latest) return findings;
  find("stale").hidden = false; // The page then asks you to run the experiments again.
  return undefined;
}

/** Waits for files that a page can't do without, and explains what to do if they are not there. */
export async function orExplain<T>(files: Promise<T>): Promise<T> {
  try {
    const contents = await files;
    find("loading").hidden = true;
    return contents;
  } catch (error) {
    find("loading").textContent = "The trained model could not be opened. Is trained/ there? To make one, run: npm run train";
    throw error;
  }
}
