import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { transformWithEsbuild } from "vite";

const source = new URL("../src/lib/gpa-grade.ts", import.meta.url);
const { code } = await transformWithEsbuild(await readFile(source, "utf8"), source.pathname);
const { parseGpaPoints } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const standard = "4.0标准制";
const percentage = "百分制转4.0";

test("preserves numeric bands and distinguishes real zeros from invalid input", () => {
  for (const scale of [standard, percentage]) {
    for (const [input, points] of [["0", 0], ["59.9", 0], ["60", 1], [" 85.5 ", 3.7], ["89.9", 3.7], ["100", 4]]) {
      assert.equal(parseGpaPoints(input, scale), points, input);
    }
    for (const input of ["", " ", "-1", "100.01", "85abc", "9e1", "0x50", "NaN", "85/100", "85..5"]) {
      assert.equal(parseGpaPoints(input, scale), null, input);
    }
  }
});

test("revalidates original letter grades under the selected scale", () => {
  assert.equal(parseGpaPoints(" a- ", standard), 3.7);
  assert.equal(parseGpaPoints("F", standard), 0);
  assert.equal(parseGpaPoints("A-", percentage), null);
  assert.equal(parseGpaPoints("constructor", standard), null);
  assert.equal(parseGpaPoints("90", "unknown"), null);
});
