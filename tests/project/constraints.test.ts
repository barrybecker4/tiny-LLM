import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("the entire model stays under 1,000 lines and uses no external libraries", (t) => {
  const folder = new URL("../../model/", import.meta.url);
  let lines = 0;
  for (const name of readdirSync(folder)) {
    assert.ok(name.endsWith(".ts") && !name.endsWith(".test.ts"), `Unexpected file in model/: ${name}`);
    const source = readFileSync(new URL(name, folder), "utf8");
    if (source) lines += source.split("\n").length - Number(source.endsWith("\n"));
    for (const [, path] of source.matchAll(/(?:from|import)\s*["']([^"']+)["']/g)) {
      assert.match(path, /^(\.\/|node:)/, `${name} imports ${path}`);
    }
  }
  t.diagnostic(`model/ contains ${lines} lines, including comments and blanks`);
  assert.ok(lines < 1000, `Expected fewer than 1,000 lines, got ${lines}`);
});
