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

export interface DraftReferenceSource {
  id: string;
  type: "grade" | "profile";
  content: string;
}

// These are records available for manual review, not verified citations
// linking a generated sentence to a source.
export function getDraftReferenceSources(data: {
  profile?: { full_name?: string | null; major?: string | null } | null;
  transcripts?: { weighted_gpa?: number | null; unweighted_gpa?: number | null }[] | null;
}): DraftReferenceSource[] {
  const sources: DraftReferenceSource[] = [];
  const profileParts = [
    data.profile?.full_name ? `姓名: ${data.profile.full_name}` : "",
    data.profile?.major ? `专业: ${data.profile.major}` : "",
  ].filter(Boolean);
  if (profileParts.length) {
    sources.push({ id: "profile", type: "profile", content: profileParts.join(", ") });
  }
  data.transcripts?.forEach((transcript, index) => {
    const gpa = transcript.weighted_gpa ?? transcript.unweighted_gpa;
    if (typeof gpa === "number" && Number.isFinite(gpa)) {
      sources.push({ id: `transcript_${index}`, type: "grade", content: `GPA: ${gpa}` });
    }
  });
  return sources;
}
