import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { transformWithEsbuild } from "vite";

const source = new URL("../src/lib/dashboard-stats.ts", import.meta.url);
const { code } = await transformWithEsbuild(await readFile(source, "utf8"), source.pathname);
const { summarizeDashboard } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const first = { name: "Latest fixture", weighted_gpa: 0, total_credits: 15, gpa_scale: "4.0标准制" };
const apps = { count: 0, error: null };

test("latest recorded GPA stays zero instead of averaging overlapping transcripts", () => {
  const result = summarizeDashboard({ count: 50, error: null, data: [first, { ...first, weighted_gpa: 4 }] }, apps);
  assert.equal(result.transcripts, 50);
  assert.equal(result.applications, 0);
  assert.equal(result.latestGpa, 0);
  assert.equal(result.latestTranscriptName, "Latest fixture");
  assert.equal(result.latestGpaScale, "4.0标准制");
});

test("unknown or unsupported GPA and zero total credits are not treated as a real zero", () => {
  for (const extra of [{ weighted_gpa: null }, { weighted_gpa: 84.6 }, { total_credits: 0 }, { total_credits: null }, { total_credits: -1 }, { gpa_scale: "5.0" }]) {
    const result = summarizeDashboard({ count: 1, error: null, data: [{ ...first, ...extra }] }, apps);
    assert.equal(result.latestGpa, null);
  }
});

test("successful empty result differs from unavailable counts", () => {
  const empty = summarizeDashboard({ count: 0, error: null, data: [] }, apps);
  assert.deepEqual(empty, { transcripts: 0, applications: 0, latestGpa: null, latestTranscriptName: null, latestGpaScale: null });
  const failed = summarizeDashboard({ count: 0, error: "fixture", data: [first] }, { count: null, error: "fixture" });
  assert.deepEqual(failed, { transcripts: null, applications: null, latestGpa: null, latestTranscriptName: null, latestGpaScale: null });
});
