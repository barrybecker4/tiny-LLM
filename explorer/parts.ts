// Brain surgery: switches off parts of a model, to find out what each one is for.

import { Grid } from "../model/grid.ts";
import { normalize } from "../model/operations.ts";
import { createRandom } from "../model/random.ts";
import { load, unload } from "../model/snapshot.ts";
import { Transformer } from "../model/transformer.ts";

export interface HeadPart {
  kind: "head";
  layer: number;
  head: number;
}

/** Something we can switch off: one attention head, the detectors of a layer, or position information. */
export type Part = HeadPart | { kind: "network"; layer: number } | { kind: "order" };

/** Every part of a model that we can switch off. Layers and heads count from 0 here, but from 1 on the page. */
export function partsOf({ shape }: Transformer): Part[] {
  const parts: Part[] = [{ kind: "order" }];
  for (let layer = 0; layer < shape.layers; layer++) {
    for (let head = 0; head < shape.heads; head++) parts.push({ kind: "head", layer, head });
    parts.push({ kind: "network", layer });
  }
  return parts;
}

export function nameOf(part: Part): string {
  if (part.kind === "order") return "Position information";
  return `Layer ${part.layer + 1}, ${part.kind === "head" ? `attention head ${part.head + 1}` : "detectors"}`;
}

/**
 * Makes a copy of a model with some parts switched off. Every part adds what it found to a word's row, after
 * multiplying it by some of the model's numbers. If we turn those numbers into 0, the part adds nothing.
 * It still looks and calculates, but nobody hears about it.
 */
export function switchOff(model: Transformer, parts: readonly Part[]): Transformer {
  const copy = new Transformer(createRandom(0), model.shape);
  load(copy, unload(model));
  for (const part of parts) {
    if (part.kind === "order") copy.positions.values.fill(0);
    else if (part.kind === "network") copy.layers[part.layer].respond.values.fill(0);
    else {
      // The heads' findings lie next to each other, so each head has its own block of rows in 'combine'.
      const block = copy.layers[part.layer].combine.values.length / model.shape.heads;
      copy.layers[part.layer].combine.values.fill(0, part.head * block, (part.head + 1) * block);
    }
  }
  return copy;
}

/**
 * A gentler kind of surgery, to check the first kind. Silence is something the rest of the model has never heard, so
 * it could do damage of its own. Here, one head keeps talking, but always says the same: the average of what it
 * found in some example texts. That sounds normal, but it holds no news about the story at hand.
 */
export function repeatAverage(model: Transformer, { layer, head }: HeadPart, examples: number[][]): Transformer {
  const copy = switchOff(model, []);
  const usual = model.layers[layer].heads[head];
  const width = usual.toValue.columns;
  const average = new Float64Array(width);
  const count = examples.reduce((total, words) => total + words.length, 0);
  for (const words of examples) {
    const found = usual.lookBack(normalize(model.stages(words)[layer]));
    found.values.forEach((value, i) => (average[i % width] += value / count));
  }
  copy.layers[layer].heads[head].lookBack = (rows) => {
    const same = new Grid(rows.rows, width);
    same.values.forEach((_, i) => (same.values[i] = average[i % width]));
    return same;
  };
  return copy;
}
