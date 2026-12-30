import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { transformWithEsbuild } from "vite";

const source = new URL("../src/lib/gpa-grade.ts", import.meta.url);
const { code } = await transformWithEsbuild(await readFile(source, "utf8"), source.pathname);
const { parseGpaPoints, parseGpaCredits, calculateGpaStats } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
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

test("credits distinguish explicit zero and fractions from missing or invalid values", () => {
  for (const [value, credits] of [["0", 0], [" 0.0 ", 0], ["3", 3], [".5", 0.5], ["1.25", 1.25]]) {
    assert.equal(parseGpaCredits(value), credits, value);
  }
  for (const value of ["", " ", "-1", "2abc", "NaN", "Infinity", "2e3", "0x10", "9".repeat(400)]) {
    assert.equal(parseGpaCredits(value), null, value);
  }
});

test("no courses or all zero credits have no weighted GPA", () => {
  assert.deepEqual(calculateGpaStats([]), {totalCredits:0,weightedGPA:null,unweightedGPA:null});
  assert.deepEqual(calculateGpaStats([{parsedCredits:0,gpaPoints:4},{parsedCredits:0,gpaPoints:0}]),
    {totalCredits:0,weightedGPA:null,unweightedGPA:2});
});

test("actual failure with credits is a real weighted zero; zero-credit courses do not affect it", () => {
  assert.deepEqual(calculateGpaStats([{parsedCredits:3,gpaPoints:0},{parsedCredits:0,gpaPoints:4}]),
    {totalCredits:3,weightedGPA:0,unweightedGPA:2});
  assert.deepEqual(calculateGpaStats([{parsedCredits:1,gpaPoints:3},{parsedCredits:2,gpaPoints:4}]),
    {totalCredits:3,weightedGPA:3.67,unweightedGPA:3.5});
});

test("invalid arithmetic does not create a NaN or infinite GPA", () => {
  assert.equal(calculateGpaStats([{parsedCredits:1e308,gpaPoints:4},{parsedCredits:1e308,gpaPoints:4}]), null);
  assert.deepEqual(calculateGpaStats([{parsedCredits:1e308,gpaPoints:4}]), {totalCredits:1e308,weightedGPA:4,unweightedGPA:4});
});
