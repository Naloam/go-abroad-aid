import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { transformWithEsbuild } from "vite";

const source = new URL("../src/lib/application-draft.ts", import.meta.url);
const { code } = await transformWithEsbuild(await readFile(source, "utf8"), source.pathname);
const { readDraftTexts, getDraftReferenceSources } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);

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
      { weighted_gpa: 0, unweighted_gpa: 3.5 },
      { weighted_gpa: null, unweighted_gpa: 3.2 },
      { weighted_gpa: null, unweighted_gpa: null },
    ],
  });
  assert.deepEqual(sources, [
    { id: "profile", type: "profile", content: "姓名: Fixture Applicant, 专业: Software Engineering" },
    { id: "transcript_0", type: "grade", content: "GPA: 0" },
    { id: "transcript_1", type: "grade", content: "GPA: 3.2" },
  ]);
});

test("missing input records do not become fabricated reference evidence", () => {
  assert.deepEqual(getDraftReferenceSources({ profile: null, transcripts: null }), []);
  assert.deepEqual(getDraftReferenceSources({
    profile: { full_name: null, major: "" },
    transcripts: [{ weighted_gpa: NaN }, { weighted_gpa: Infinity }],
  }), []);
});
