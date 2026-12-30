export interface DashboardStats {
  transcripts: number | null;
  applications: number | null;
  latestGpa: number | null;
  latestTranscriptName: string | null;
  latestGpaScale: string | null;
}

interface CountResult {
  count: number | null;
  error: unknown;
}

interface TranscriptResult extends CountResult {
  data: Array<{
    name: string;
    weighted_gpa: number | null;
    total_credits: number | null;
    gpa_scale: string | null;
  }> | null;
}

function readCount(result: CountResult): number | null {
  return !result.error && result.count !== null && Number.isSafeInteger(result.count) && result.count >= 0
    ? result.count : null;
}

// The caller orders by creation date and requests just the latest record.
// Transcripts may overlap, cover different semesters, or use different scales;
// averaging their recorded GPAs is not a cumulative GPA calculation.
export function summarizeDashboard(transcripts: TranscriptResult, applications: CountResult): DashboardStats {
  const latest = !transcripts.error ? transcripts.data?.[0] : undefined;
  const gpa = latest?.weighted_gpa;
  const knownScale = ["4.0", "4.0标准制", "百分制转4.0"].includes(latest?.gpa_scale ?? "");
  return {
    transcripts: readCount(transcripts),
    applications: readCount(applications),
    latestGpa: knownScale && typeof latest?.total_credits === "number" && Number.isFinite(latest.total_credits) && latest.total_credits > 0 &&
      typeof gpa === "number" && Number.isFinite(gpa) && gpa >= 0 && gpa <= 4 ? gpa : null,
    latestTranscriptName: latest?.name ?? null,
    latestGpaScale: latest?.gpa_scale ?? null,
  };
}
