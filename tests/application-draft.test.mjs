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
      { weighted_gpa: 0, unweighted_gpa: 3.5, total_credits: 3 },
      { weighted_gpa: null, unweighted_gpa: 3.2 },
      { weighted_gpa: null, unweighted_gpa: null },
    ],
  });
  assert.deepEqual(sources, [
    { id: "profile", type: "profile", content: "姓名: Fixture Applicant, 专业: Software Engineering" },
    { id: "transcript_0", type: "grade", content: "GPA: 0" },
    { id: "transcript_1", type: "grade", content: "非加权 GPA: 3.2（加权 GPA 不可用）" },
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
    transcripts: [{ weighted_gpa: 0, unweighted_gpa: 3.5, total_credits: 3 }],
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
      assert.match(prompt, /GPA：0\n/);
      assert.doesNotMatch(prompt, /GPA：3.5/);
    }
  }
});

test("missing or non-finite GPA is not represented as a real score", () => {
  const missing = buildDocumentPrompt("resume", {}, "");
  assert.match(missing, /GPA：未设置/);
  assert.match(missing, /\[待补充\]/);
  assert.match(buildDocumentPrompt("personal_statement", { transcripts: [{ weighted_gpa: null, unweighted_gpa: 3.2 }] }, ""), /GPA：3.2/);
  assert.match(buildDocumentPrompt("resume", { transcripts: [{ weighted_gpa: Infinity }] }, ""), /GPA：未设置/);
});

test("zero-credit legacy GPA is not represented as weighted zero in application drafts", () => {
  const transcripts = [{weighted_gpa:0, unweighted_gpa:3.5, total_credits:0}];
  const sources = getDraftReferenceSources({transcripts});
  assert.equal(sources[0].content, "非加权 GPA: 3.5（加权 GPA 不可用）");
  const prompt = buildDocumentPrompt("resume", {transcripts}, "");
  assert.match(prompt, /非加权 GPA：3.5（加权 GPA 不可用）/);
  assert.doesNotMatch(prompt, /GPA：0\n/);
});
