// Recording: keeps what happens inside the model while it reads, so that we can watch it think.

import type { Grid } from "./grid.ts";
import { normalize, softmax } from "./operations.ts";
import type { Transformer } from "./transformer.ts";

export interface Recording {
  /** The chance of every next word: first before any layer, then after each one. Row = a word it has read. */
  guesses: Grid[];
  /** attention[layer][head] says where each word looks. Row = the word looking. Column = the word it looks at. */
  attention: Grid[][];
}

export function record(model: Transformer, words: readonly number[]): Recording {
  const stages = model.stages(words);
  return {
    // To see a guess before the model is done, we skip the layers that are left and go straight to the last step.
    guesses: stages.map((rows) => softmax(model.score(rows))),
    attention: model.layers.map((layer, i) => layer.heads.map((head) => head.attention(normalize(stages[i])))),
  };
}
