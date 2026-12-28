// A team of helpers, so that training uses several processor cores at once. Each helper has its own copy of
// the model and works out the slopes for one story. Then we add up what they found. This changes nothing
// about what the model learns. It only saves time.

import { isMainThread, parentPort, Worker } from "node:worker_threads";
import { createRandom } from "./random.ts";
import { load, unload } from "./snapshot.ts";
import type { Exercise } from "./training.ts";
import { Transformer, type Shape } from "./transformer.ts";

interface Task {
  shape: Shape;
  numbers: Float64Array;
  exercise: Exercise;
}

/** A slope for every number in the model, and how surprised the model was. */
interface Findings {
  slopes: Float64Array;
  surprise: number;
}

export class Team {
  private readonly helpers: Worker[];

  constructor(size: number) {
    this.helpers = Array.from({ length: size }, () => new Worker(new URL(import.meta.url)));
  }

  /** Gives each helper one exercise, waits until all of them are done, and adds up what they found. */
  async study(model: Transformer, exercises: Exercise[]): Promise<Findings> {
    const numbers = unload(model);
    const total: Findings = { slopes: new Float64Array(numbers.length), surprise: 0 };
    const tasks = exercises.map((exercise, i) => ask(this.helpers[i], { shape: model.shape, numbers, exercise }));
    for (const { slopes, surprise } of await Promise.all(tasks)) {
      for (let i = 0; i < slopes.length; i++) total.slopes[i] += slopes[i];
      total.surprise += surprise;
    }
    return total;
  }

  goHome(): void {
    for (const helper of this.helpers) helper.terminate();
  }
}

function ask(helper: Worker, task: Task): Promise<Findings> {
  return new Promise((resolve, reject) => {
    helper.removeAllListeners().once("message", resolve).once("error", reject);
    helper.postMessage(task);
  });
}

// This file runs again inside every helper. There, it waits for tasks instead of handing them out.
if (!isMainThread) parentPort!.on("message", ({ shape, numbers, exercise }: Task) => {
  const model = new Transformer(createRandom(0), shape);
  load(model, numbers);
  const mistake = model.surpriseAt(exercise.words, exercise.importance);
  mistake.findSlopes();
  parentPort!.postMessage({ slopes: unload(model, "slopes"), surprise: mistake.values[0] });
});
