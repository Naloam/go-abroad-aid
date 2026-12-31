import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { transformWithEsbuild } from "vite";

const source = new URL("../src/lib/application-draft.ts", import.meta.url);
const { code } = await transformWithEsbuild(await readFile(source, "utf8"), source.pathname);
const { readDraftTexts, getDraftReferenceSources, buildDocumentPrompt } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);

test("switching from populated A to incomplete B clears earlier text before save", () => {
  const a = { personal_statement: "A statement", resume_content: "A CV", research_plan: "A plan" };
  const b = { personal_statement: "B statement", resume_content: null, research_plan: "" };

  let editor = readDraftTexts(a);
  assert.deepEqual(editor, a);
  editor = readDraftTexts(b);
  assert.deepEqual(editor, { personal_statement: "B statement", resume_content: "", research_plan: "" });
  assert.deepEqual(readDraftTexts(a), a);
});

test("a new draft starts blank when stored fields are absent", () => {
  assert.deepEqual(readDraftTexts({}), { personal_statement: "", resume_content: "", research_plan: "" });
});

test("reference records preserve actual zero GPA and do not invent confidence", () => {
  const sources = getDraftReferenceSources({
    profile: { full_name: "Fixture Applicant", major: "Software Engineering" },
    transcripts: [
      { weighted_gpa: 0, unweighted_gpa: 3.5, total_credits: 3, gpa_scale: "4.0标准制" },
      { weighted_gpa: null, unweighted_gpa: 3.2, gpa_scale: "4.0" },
      { weighted_gpa: null, unweighted_gpa: null },
    ],
  });
  assert.deepEqual(sources, [
    { id: "profile", type: "profile", content: "姓名: Fixture Applicant, 专业: Software Engineering" },
    { id: "transcript_0", type: "grade", content: "成绩单 1：单份成绩单记录的加权 GPA: 0/4.0（4.0标准制）" },
    { id: "transcript_1", type: "grade", content: "成绩单 2：单份成绩单记录的非加权 GPA: 3.2/4.0（4.0；加权 GPA 不可用）" },
  ]);
});

test("missing input records do not become fabricated reference evidence", () => {
  assert.deepEqual(getDraftReferenceSources({ profile: null, transcripts: null }), []);
  assert.deepEqual(getDraftReferenceSources({
    profile: { full_name: null, major: "" },
    transcripts: [{ weighted_gpa: NaN }, { weighted_gpa: Infinity }],
  }), []);
});

test("each document has its own academic context rather than a reference to a previous request", () => {
  const data = {
    profile: { full_name: "Fixture Applicant", major: "Computer Science", target_degree: "MPhil" },
    transcripts: [{ weighted_gpa: 0, unweighted_gpa: 3.5, total_credits: 3, gpa_scale: "4.0标准制" }],
    preferences: { target_countries: ["Hong Kong"], preferred_fields: ["Computer Vision"] },
  };
  for (const kind of ["personal_statement", "resume", "research_plan"]) {
    const prompt = buildDocumentPrompt(kind, data, `Description for ${kind}`);
    for (const fact of ["Computer Science", "MPhil", "Hong Kong", "Computer Vision", `Description for ${kind}`]) {
      assert.ok(prompt.includes(fact), `Missing ${fact} in ${kind}`);
    }
    assert.doesNotMatch(prompt, /学生信息同上/);
    assert.match(prompt, /不得编造/);
    if (kind === "research_plan") {
      assert.doesNotMatch(prompt, /Fixture Applicant|GPA：/);
    } else {
      assert.match(prompt, /姓名：Fixture Applicant/);
      assert.match(prompt, /单份成绩单记录的加权 GPA：0\/4.0（4.0标准制）/);
      assert.doesNotMatch(prompt, /GPA：3.5/);
    }
  }
});

test("missing or non-finite GPA is not represented as a real score", () => {
  const missing = buildDocumentPrompt("resume", {}, "");
  assert.match(missing, /GPA：未设置/);
  assert.match(missing, /\[待补充\]/);
  assert.match(buildDocumentPrompt("personal_statement", { transcripts: [{ weighted_gpa: null, unweighted_gpa: 3.2, gpa_scale: "4.0" }] }, ""), /GPA：3.2/);
  assert.match(buildDocumentPrompt("resume", { transcripts: [{ weighted_gpa: Infinity }] }, ""), /GPA：未设置/);
});

test("zero-credit legacy GPA is not represented as weighted zero in application drafts", () => {
  const transcripts = [{weighted_gpa:0, unweighted_gpa:3.5, total_credits:0,gpa_scale:"4.0标准制"}];
  const sources = getDraftReferenceSources({transcripts});
  assert.equal(sources[0].content, "成绩单 1：单份成绩单记录的非加权 GPA: 3.5/4.0（4.0标准制；加权 GPA 不可用）");
  const prompt = buildDocumentPrompt("resume", {transcripts}, "");
  assert.match(prompt, /非加权 GPA：3.5\/4.0（4.0标准制；加权 GPA 不可用）/);
  assert.doesNotMatch(prompt, /加权 GPA：0\/4.0/);
});

test("multiple transcript records never select an arbitrary cumulative GPA for the draft", () => {
  const old = { name: "Semester A", weighted_gpa: 2.1, total_credits: 20, gpa_scale: "4.0标准制" };
  const recent = { name: "Semester B", weighted_gpa: 3.9, total_credits: 20, gpa_scale: "百分制转4.0" };
  for (const transcripts of [[old, recent], [recent, old]]) {
    const prompt = buildDocumentPrompt("resume", { transcripts }, "");
    assert.match(prompt, /GPA：待核实（多份成绩单/);
    assert.doesNotMatch(prompt, /GPA：(?:2.1|3.9)/);
    const sources = getDraftReferenceSources({ transcripts });
    assert.equal(sources.length, 2);
    assert.ok(sources.some(s => s.content.includes("Semester A") && s.content.includes("2.1/4.0")));
    assert.ok(sources.some(s => s.content.includes("Semester B") && s.content.includes("3.9/4.0")));
  }
});

test("unknown or unsupported GPA scale is not presented as a verified 4-point GPA", () => {
  for (const gpa_scale of [null, undefined, "5.0", "百分制"]) {
    const transcripts = [{ weighted_gpa: 3.5, unweighted_gpa: 3.4, total_credits: 20, gpa_scale }];
    assert.match(buildDocumentPrompt("resume", { transcripts }, ""), /GPA：未设置/);
    assert.deepEqual(getDraftReferenceSources({ transcripts }), []);
  }
});

test("single known-scale record indicates weighted scope and scale instead of implying cumulative GPA", () => {
  const transcripts = [{ name: "One semester", weighted_gpa: 0, total_credits: 20, gpa_scale: "百分制转4.0" }];
  const prompt = buildDocumentPrompt("personal_statement", { transcripts }, "");
  assert.match(prompt, /单份成绩单记录的加权 GPA：0\/4.0（百分制转4.0）/);
  assert.match(prompt, /不得推断累计 GPA/);
});
