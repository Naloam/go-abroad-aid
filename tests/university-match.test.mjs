import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { transformWithEsbuild } from "vite";

const source = new URL("../src/lib/university-match.ts", import.meta.url);
const { code } = await transformWithEsbuild(await readFile(source, "utf8"), source.pathname);
const { calculateMatchScore, compareMatchPriority, parseTuitionBudget, readTranscriptGpa } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const prefs = {
  currentGpa: 3.5, degreeLevel: "master", budgetMin: 0, budgetMax: 5000,
  targetCountries: [], preferredFields: [],
};
const program = {
  avg_gpa: 3.1, min_gpa: 3.8, tuition_usd: 50000, scholarship_available: false,
  degree_level: "master", field: "engineering", university: { country: "Test", ranking_qs: 40 },
};

test("high preference score does not hide a GPA or budget conflict", () => {
  const result = calculateMatchScore(program, prefs);
  assert.equal(result.score, 90);
  assert.equal("category" in result, false);
  assert.match(result.warnings.join(" "), /低于记录的最低 GPA.*学费超过预算上限.*不计入资助/);
});

test("unknown GPA is not substituted; recorded zero remains a numeric GPA", () => {
  const result = calculateMatchScore(program, { ...prefs, currentGpa: null });
  assert.equal(result.score, 50);
  assert.match(result.warnings.join(" "), /GPA 未填写/);
  assert.equal(calculateMatchScore(program, { ...prefs, currentGpa: 84.6 }).score, 50);
  const zero = calculateMatchScore(program, { ...prefs, currentGpa: 0 });
  assert.equal(zero.score, 55);
  assert.match(zero.warnings.join(" "), /低于记录的最低 GPA/);
});

test("possible scholarships do not make over-budget tuition affordable", () => {
  const result = calculateMatchScore({ ...program, scholarship_available: true }, prefs);
  assert.match(result.warnings.join(" "), /学费超过预算上限.*是否获奖待核实/);
  assert.equal(result.score, 90);
});

test("zero tuition fits a zero budget; missing tuition and GPA figures are unknown", () => {
  const free = calculateMatchScore({ ...program, tuition_usd: 0 }, { ...prefs, budgetMax: 0 });
  assert.equal(free.score, 100);
  const unknown = calculateMatchScore({ ...program, min_gpa: null, avg_gpa: null, tuition_usd: null }, prefs);
  assert.match(unknown.warnings.join(" "), /最低 GPA.*平均 GPA.*学费未录入/);
  assert.equal(unknown.score, 50);
});


test("recorded GPA or tuition conflicts sort behind other programs", () => {
  const ranked = [
    { id: "too-expensive", ...program, min_gpa: 3.3, scholarship_available: true },
    { id: "below-minimum", ...program, tuition_usd: 4000 },
    { id: "within-budget", ...program, min_gpa: 3.3, avg_gpa: 3.6, tuition_usd: 4000 },
    { id: "needs-verification", ...program, min_gpa: null, avg_gpa: null, tuition_usd: null },
  ].map((p) => {
    const { score, hasRecordedConflict } = calculateMatchScore(p, prefs);
    return { id: p.id, matchScore: score, hasRecordedConflict };
  });

  assert.ok(ranked[0].matchScore > ranked[2].matchScore);
  assert.ok(ranked[1].matchScore > ranked[2].matchScore);
  assert.equal(ranked[3].hasRecordedConflict, false);
  assert.deepEqual(ranked.sort(compareMatchPriority).map((entry) => entry.id), [
    "within-budget", "needs-verification", "below-minimum", "too-expensive",
  ]);
});

test("empty tuition budget uses defaults without overriding explicit zero", () => {
  assert.deepEqual(parseTuitionBudget("", ""), { budgetMin: 0, budgetMax: 100000 });
  assert.deepEqual(parseTuitionBudget("", "0"), { budgetMin: 0, budgetMax: 0 });
  assert.deepEqual(parseTuitionBudget("5000.25", "5000.75"), { budgetMin: 5000.25, budgetMax: 5000.75 });
});

test("invalid or reversed tuition budgets are rejected", () => {
  assert.equal(parseTuitionBudget("8000", "4000"), null);
  assert.equal(parseTuitionBudget("-1", "4000"), null);
  assert.equal(parseTuitionBudget("", "-1"), null);
  assert.equal(parseTuitionBudget("", "Infinity"), null);
});

test("programs at the requested degree level rank ahead of higher-scoring mismatches", () => {
  const mismatched = calculateMatchScore({ ...program, degree_level: "phd", min_gpa: 3.0, tuition_usd: 4000 }, prefs);
  const requested = calculateMatchScore({ ...program, degree_level: "master", min_gpa: 3.0, avg_gpa: 4.0, tuition_usd: 4000 }, prefs);
  assert.ok(mismatched.score > requested.score);
  assert.equal(mismatched.hasRecordedConflict, true);
  assert.match(mismatched.warnings.join(" "), /学位层次与申请偏好不符/);
  assert.equal(requested.hasRecordedConflict, false);
  assert.deepEqual([
    { id: "phd", matchScore: mismatched.score, hasRecordedConflict: mismatched.hasRecordedConflict },
    { id: "master", matchScore: requested.score, hasRecordedConflict: requested.hasRecordedConflict },
  ].sort(compareMatchPriority).map((entry) => entry.id), ["master", "phd"]);
});

test("legacy zero-credit weighted GPA never becomes a matching score", () => {
  assert.equal(readTranscriptGpa({weighted_gpa:0,total_credits:0,gpa_scale:"4.0标准制"}), null);
  assert.equal(readTranscriptGpa({weighted_gpa:0,total_credits:3,gpa_scale:"4.0标准制"}), 0);
  assert.equal(readTranscriptGpa({weighted_gpa:3,total_credits:3,gpa_scale:"5.0"}), null);
  assert.equal(readTranscriptGpa({weighted_gpa:3,total_credits:null,gpa_scale:"4.0"}), null);
});

test("GPA scoring treats decimal threshold boundaries consistently", () => {
  const base = { ...program, min_gpa: null, tuition_usd: null, university: { country: "Test", ranking_qs: null } };
  for (const [currentGpa, avg_gpa, points] of [
    [3.5, 3.2, 40], [4, 3.7, 40], [3.49, 3.2, 30],
    [3.0, 3.2, 20], [2.99, 3.2, 5], [3.2, 3.2, 30],
    [3.1999999, 3.2, 20], [3.4999999, 3.2, 30], [2.9999999, 3.2, 5],
  ]) {
    const result = calculateMatchScore({ ...base, avg_gpa }, { ...prefs, currentGpa });
    assert.equal(result.score, 45 + points, `${currentGpa} / ${avg_gpa}`);
  }
});

test("minimum GPA conflict is not rounded away by preference score tolerance", () => {
  const result = calculateMatchScore({ ...program, min_gpa: 3.5 }, { ...prefs, currentGpa: 3.4999999 });
  assert.equal(result.hasRecordedConflict, true);
  assert.match(result.warnings.join(" "), /低于记录的最低 GPA/);
});

test("only positive integer recorded ranks receive QS points", () => {
  const base = { ...program, min_gpa: null, avg_gpa: null, tuition_usd: null };
  for (const rank of [null, 0, -1, 49.5, NaN, Infinity, -Infinity, "20", Number.MAX_SAFE_INTEGER + 1]) {
    const result = calculateMatchScore({ ...base, university: { country: "Test", ranking_qs: rank } }, prefs);
    assert.equal(result.score, 45, String(rank));
    assert.match(result.warnings.join(" "), /QS 排名.*待核实/);
    assert.ok(!result.reasons.some(reason => reason.includes("大学")));
  }
  for (const [rank, points] of [[1, 5], [50, 5], [51, 3], [200, 3], [201, 0]]) {
    const result = calculateMatchScore({ ...base, university: { country: "Test", ranking_qs: rank } }, prefs);
    assert.equal(result.score, 45 + points, String(rank));
    assert.doesNotMatch(result.warnings.join(" "), /QS 排名.*待核实/);
  }
});

test("bad tuition values are unknown rather than affordable or a budget conflict", () => {
  const base = { ...program, min_gpa: null, avg_gpa: null, university: { country: "Test", ranking_qs: null } };
  for (const tuition_usd of [null, -1, NaN, Infinity, "0"]) {
    const result = calculateMatchScore({ ...base, tuition_usd }, prefs);
    assert.equal(result.score, 45);
    assert.equal(result.hasRecordedConflict, false);
    assert.match(result.warnings.join(" "), /学费未录入或待核实/);
  }
});
