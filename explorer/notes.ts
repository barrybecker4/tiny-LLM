// What a student did in the lesson. It is saved in their own browser only, so that they can close the page and come back.

export interface Notes {
  /** The step they are at. */
  step: string;
  /** When they started, and when they reached the last step, in milliseconds. */
  started: number;
  finished?: number;
  /** Their first answer to the question in each step, and whether it was right. A prediction is neither right nor wrong. */
  answers: Record<string, { text: string; right?: boolean }>;
  /** The steps in which they have seen the right answer: they found it, asked for it, or finished the experiment. */
  found: string[];
  explanation: string;
  confusing: string;
}

const NAME = "tiny-llm-lesson";

export function freshNotes(step: string): Notes {
  return { step, started: Date.now(), answers: {}, found: [], explanation: "", confusing: "" };
}

export function openNotes(firstStep: string): Notes {
  try {
    return { ...freshNotes(firstStep), ...JSON.parse(localStorage.getItem(NAME) ?? "{}") };
  } catch {
    return freshNotes(firstStep); // Some browsers don't allow saving. The lesson works without it.
  }
}

/** Has this browser ever opened the lesson? */
export function hasNotes(): boolean {
  try {
    return localStorage.getItem(NAME) !== null;
  } catch {
    return false;
  }
}

export function saveNotes(notes: Notes): void {
  try {
    localStorage.setItem(NAME, JSON.stringify(notes));
  } catch { /* See above. */ }
}

/** The notes as a text, for whoever gave them the lesson. `steps` has the name of each step by its id, in order. */
export function writeUp({ started, finished, answers, explanation, confusing }: Notes, steps: Map<string, string>): string {
  const minutes = finished === undefined ? undefined : Math.round((finished - started) / 60_000);
  const verdict = (right?: boolean) => (right === undefined ? "prediction" : right ? "right" : "wrong");
  const lines = [...steps].filter(([id]) => id in answers).map(([id, name]) => `- ${name}: ${answers[id].text} (${verdict(answers[id].right)})`);
  return [
    "How the model finds the ball, in my own words:", explanation.trim() || "(nothing yet)", "",
    "What was confusing or boring:", confusing.trim() || "(nothing yet)", "",
    "My first answers:", ...lines, "",
    `Time until the last step: ${minutes === undefined ? "unknown" : `${minutes} minutes, with any breaks`}`,
  ].join("\n");
}
