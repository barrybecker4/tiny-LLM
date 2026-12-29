import assert from "node:assert/strict";
import { test } from "node:test";
import { createRandom } from "../../model/random.ts";
import { openSnapshot, takeSnapshot, unload } from "../../model/snapshot.ts";
import { Transformer } from "../../model/transformer.ts";
import { SMALL } from "./fixtures.ts";

test("a model opened from a snapshot is the same model", () => {
  const model = new Transformer(createRandom(1), SMALL);
  const copy = openSnapshot(JSON.parse(JSON.stringify(takeSnapshot(model, 0))));
  assert.deepEqual(copy.shape, model.shape);
  const [before, after] = [unload(model), unload(copy)];
  before.forEach((number, i) => assert.ok(Math.abs(number - after[i]) < 1e-7));
});

test("snapshots with a missing or extra weight are rejected", () => {
  const snapshot = takeSnapshot(new Transformer(createRandom(1), SMALL), 0);
  const bytes = atob(snapshot.numbers);
  for (const wrong of [bytes.slice(0, -4), bytes + bytes.slice(0, 4)]) {
    assert.throws(() => openSnapshot({ ...snapshot, numbers: btoa(wrong) }), /number of weights/);
  }
});
