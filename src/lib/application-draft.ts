export type DraftTexts = {
  personal_statement: string;
  resume_content: string;
  research_plan: string;
};

export function readDraftTexts(
  application: { [Field in keyof DraftTexts]?: string | null },
): DraftTexts {
  return {
    personal_statement: application.personal_statement ?? "",
    resume_content: application.resume_content ?? "",
    research_plan: application.research_plan ?? "",
  };
}
