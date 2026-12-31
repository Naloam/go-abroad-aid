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

interface TranscriptGpa {
  name?: string | null;
  gpa_scale?: string | null;
  weighted_gpa?: number | null;
  unweighted_gpa?: number | null;
  total_credits?: number | null;
}

function describeGpa(transcript: TranscriptGpa | undefined, separator: string): string | null {
  const scale = transcript?.gpa_scale;
  // Do not infer the GPA denominator from the numeric value alone.
  if (!scale || !["4.0", "4.0标准制", "百分制转4.0"].includes(scale)) return null;
  const credits = transcript?.total_credits;
  const weighted = transcript?.weighted_gpa;
  const unweighted = transcript?.unweighted_gpa;
  const valid = (gpa: number | null | undefined): gpa is number =>
    typeof gpa === "number" && Number.isFinite(gpa) && gpa >= 0 && gpa <= 4;
  if (typeof credits === "number" && Number.isFinite(credits) && credits > 0 && valid(weighted)) {
    return `单份成绩单记录的加权 GPA${separator}${weighted}/4.0（${scale}）`;
  }
  if (valid(unweighted)) {
    return `单份成绩单记录的非加权 GPA${separator}${unweighted}/4.0（${scale}；加权 GPA 不可用）`;
  }
  return null;
}

// These are records available for manual review, not verified citations
// linking a generated sentence to a source.
export function getDraftReferenceSources(data: {
  profile?: { full_name?: string | null; major?: string | null } | null;
  transcripts?: TranscriptGpa[] | null;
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
    const gpa = describeGpa(transcript, ": ");
    if (gpa !== null) {
      sources.push({ id: `transcript_${index}`, type: "grade", content: `${transcript.name?.trim() || `成绩单 ${index + 1}`}：${gpa}` });
    }
  });
  return sources;
}

export type DocumentKind = "personal_statement" | "resume" | "research_plan";

interface PromptData {
  profile?: { full_name?: string | null; major?: string | null; target_degree?: string | null } | null;
  transcripts?: TranscriptGpa[] | null;
  preferences?: { target_countries?: string[] | null; preferred_fields?: string[] | null } | null;
}

export function buildDocumentPrompt(type: DocumentKind, userData: PromptData, userDescription: string): string {
  const { profile, transcripts, preferences } = userData;
  // Records may cover overlapping semesters, or include only selected
  // courses. Never choose the first record as the applicant's overall GPA.
  const gpa = transcripts && transcripts.length > 1
    ? "GPA：待核实（多份成绩单，须由学生确认口径及应使用的成绩；不得选择任意一份或平均）"
    : describeGpa(transcripts?.[0], "：");
  const academicContext = `学生学术与申请背景：
- 专业：${profile?.major || "未设置"}
- 目标学位：${profile?.target_degree || "未设置"}
- 目标国家：${preferences?.target_countries?.join(", ") || "未设置"}
- 目标专业：${preferences?.preferred_fields?.join(", ") || "未设置"}`;
  const studentContext = `${academicContext}
- 姓名：${profile?.full_name || "未设置"}
- ${gpa ?? "GPA：未设置"}`;

  let basePrompt = "";
  if (type === 'personal_statement') {
    basePrompt = `请为一位中国学生生成个人陈述(Personal Statement)。

${studentContext}

${userDescription ? `学生自述：\n${userDescription}\n` : ''}

要求：
1. 内容要具体、有说服力，突出学术背景和研究兴趣
2. 语言要流畅、专业，符合英文学术写作规范
3. 突出学生的优势和潜力，展现个人特色
4. 字数控制在800-1000字
5. 结构清晰：开头引入、学术背景、研究兴趣、选择理由、未来规划、结尾总结
${userDescription ? '6. 请根据学生自述的内容进行个性化撰写' : ''}`;
  } else if (type === 'resume') {
    basePrompt = `请为一位中国学生生成英文简历(Resume/CV)。

${studentContext}

${userDescription ? `学生自述：\n${userDescription}\n` : ''}

要求：
1. 使用专业的简历格式
2. 包含：联系信息、教育背景、研究经历、项目经历、技能、获奖等部分
3. 突出学术成就和研究能力
4. 适合${profile?.target_degree || '研究生'}申请使用
${userDescription ? '5. 请根据学生自述的经历和技能进行个性化撰写' : ''}`;
  } else if (type === 'research_plan') {
    basePrompt = `请为一位中国学生生成研究计划(Research Plan)。

${academicContext}

${userDescription ? `学生自述：\n${userDescription}\n` : ''}

要求：
1. 包含研究背景、研究问题、研究方法、预期成果等部分
2. 体现学术水平和研究思维
3. 与申请专业高度相关
4. 字数控制在1000-1500字
${userDescription ? '5. 请根据学生自述的研究兴趣和想法进行个性化撰写' : ''}`;
  }

  return basePrompt + "\n事实约束：仅使用明确提供的事实，不得编造经历、奖项、成绩、论文或联系方式；缺少的事实写作 [待补充]。单份成绩单中的 GPA 仅代表该记录，不得推断累计 GPA；若成绩待核实或未设置，写作 [待补充]。研究计划中的拟议方法与预期成果必须明确标为计划，而非已完成工作。";
}
