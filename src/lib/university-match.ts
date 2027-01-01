export interface Preferences {
  targetCountries: string[];
  degreeLevel: string;
  budgetMin: number;
  budgetMax: number;
  preferredFields: string[];
  currentGpa: number | null;
}

export function parseTuitionBudget(min: string, max: string): Pick<Preferences, "budgetMin" | "budgetMax"> | null {
  const budgetMin = min.trim() === "" ? 0 : Number(min);
  const budgetMax = max.trim() === "" ? 100000 : Number(max);
  if (!Number.isFinite(budgetMin) || !Number.isFinite(budgetMax) || budgetMin < 0 || budgetMax < budgetMin) {
    return null;
  }
  return { budgetMin, budgetMax };
}

interface MatchProgram {
  avg_gpa: number | null;
  min_gpa: number | null;
  tuition_usd: number | null;
  scholarship_available: boolean | null;
  degree_level: string;
  field: string | null;
  university: { country: string; ranking_qs: number | null };
}

export function isFourPointGpa(gpa: number | null): gpa is number {
  return typeof gpa === "number" && Number.isFinite(gpa) && gpa >= 0 && gpa <= 4;
}

export function isRecordedTuition(tuition: unknown): tuition is number {
  return typeof tuition === "number" && Number.isFinite(tuition) && tuition >= 0;
}

export function isRecordedQsRank(rank: unknown): rank is number {
  return typeof rank === "number" && Number.isSafeInteger(rank) && rank > 0;
}

// Legacy records with zero or unknown total credits cannot establish weighted GPA.
export function readTranscriptGpa(data: { weighted_gpa: number | null; total_credits: number | null; gpa_scale: string | null }): number | null {
  return ["4.0", "4.0标准制", "百分制转4.0"].includes(data.gpa_scale ?? "") &&
    typeof data.total_credits === "number" && Number.isFinite(data.total_credits) && data.total_credits > 0 &&
    isFourPointGpa(data.weighted_gpa) ? data.weighted_gpa : null;
}

export function calculateMatchScore(program: MatchProgram, prefs: Preferences) {
  let score = 0;
  const reasons: string[] = [];

  const warnings: string[] = [];
  let hasRecordedConflict = false;
  const { currentGpa } = prefs;
  if (!isFourPointGpa(currentGpa)) {
    warnings.push("GPA 未填写或不是 4.0 制，无法比较");
  } else {
    if (!isFourPointGpa(program.min_gpa)) {
      warnings.push("项目最低 GPA 或计分口径待核实");
    } else if (currentGpa < program.min_gpa) {
      hasRecordedConflict = true;
      warnings.push("若计分口径一致，低于记录的最低 GPA");
    }
    if (isFourPointGpa(program.avg_gpa)) {
      const gap = currentGpa - program.avg_gpa;
      // GPA inputs are bounded to 4.0. Allow only binary floating-point
      // representation noise at preference-score thresholds (e.g. 3.5 - 3.2).
      // Do not apply this tolerance to the separate minimum GPA check.
      const tolerance = 4 * Number.EPSILON;
      score += gap >= 0.3 - tolerance ? 40 : gap >= 0 ? 30 : gap >= -0.2 - tolerance ? 20 : 5;
      reasons.push(`GPA 数值对照：${currentGpa} / 项目记录均值 ${program.avg_gpa}`);
    } else {
      warnings.push("项目平均 GPA 缺失或无法比较");
    }
  }

  // 国家匹配 (20分)
  if (prefs.targetCountries.length === 0 || prefs.targetCountries.includes(program.university.country)) {
    score += 20;
    if (prefs.targetCountries.includes(program.university.country)) {
      reasons.push(`符合目标国家偏好`);
    }
  }

  // 学位层次匹配 (15分)
  if (program.degree_level === prefs.degreeLevel) {
    score += 15;
    reasons.push(`学位层次匹配`);
  } else {
    hasRecordedConflict = true;
    warnings.push("学位层次与申请偏好不符");
  }

  // 专业领域匹配 (10分)
  if (prefs.preferredFields.length === 0 || prefs.preferredFields.includes(program.field || '')) {
    score += 10;
    if (prefs.preferredFields.includes(program.field || '')) {
      reasons.push(`专业领域匹配`);
    }
  }

  // Compare listed tuition before optional funding, with no assumed award.
  if (!isRecordedTuition(program.tuition_usd)) {
    warnings.push("学费未录入或待核实");
  } else if (program.tuition_usd > prefs.budgetMax) {
    hasRecordedConflict = true;
    warnings.push("未扣资助的学费超过预算上限");
  } else if (program.tuition_usd >= prefs.budgetMin) {
    score += 10;
    reasons.push("记录学费在预算范围内");
  }
  if (program.scholarship_available === true) {
    warnings.push("记录有奖学金，但金额与是否获奖待核实");
  } else if (program.scholarship_available === false) {
    warnings.push("未标有奖学金，不计入资助");
  } else {
    warnings.push("奖学金信息待核实");
  }

  // A missing/invalid ordinal rank is not a top-ranked university.
  const rank = program.university.ranking_qs;
  if (!isRecordedQsRank(rank)) {
    warnings.push("QS 排名缺失或待核实");
  } else if (rank <= 50) {
    score += 5;
    reasons.push("记录 QS 排名前 50");
  } else if (rank <= 200) {
    score += 3;
    reasons.push("记录 QS 排名前 200");
  }

  return { score, reasons, warnings, hasRecordedConflict };
}


type MatchPriority = { matchScore: number; hasRecordedConflict: boolean };

export function compareMatchPriority(a: MatchPriority, b: MatchPriority): number {
  return Number(a.hasRecordedConflict) - Number(b.hasRecordedConflict) || b.matchScore - a.matchScore;
}
