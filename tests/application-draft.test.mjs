import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { transformWithEsbuild } from "vite";

const source = new URL("../src/lib/application-draft.ts", import.meta.url);
const { code } = await transformWithEsbuild(await readFile(source, "utf8"), source.pathname);
const { readDraftTexts } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);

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
