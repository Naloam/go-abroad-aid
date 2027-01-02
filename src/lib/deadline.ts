// DATE columns represent calendar days, not midnight instants in the user's
// timezone. Count from the local calendar date and compare UTC day ordinals
// to avoid time-of-day/DST errors. No application-specific hour is inferred.
const DAY_MS = 86400000;

function dateOrdinal(value?: string | null): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) {
    return null;
  }
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    return null;
  }
  return timestamp / DAY_MS;
}

export function calendarDaysUntil(value?: string | null, now = new Date()): number | null {
  const target = dateOrdinal(value);
  if (target === null || !Number.isFinite(now.getTime())) return null;
  const localDate = new Date(0);
  localDate.setUTCFullYear(now.getFullYear(), now.getMonth(), now.getDate());
  return target - localDate.getTime() / DAY_MS;
}

export function formatCalendarDate(value?: string | null): string {
  if (!value) return "未设置";
  if (dateOrdinal(value) === null) return "日期待核实";
  return `${value.slice(0, 4)}年${value.slice(5, 7)}月${value.slice(8, 10)}日`;
}

type DeadlineKind = "application" | "recommendation";
export type DeadlineState = "inactive" | "unknown" | "overdue" | "upcoming" | "later";

const deadlineRules = {
  application: { active: ["not_started", "in_progress"], window: 30 },
  recommendation: { active: ["pending", "requested"], window: 14 },
} as const;

export function deadlineInfo(value: string | null | undefined, status: string, kind: DeadlineKind, now = new Date()) {
  const days = calendarDaysUntil(value, now);
  const dateLabel = formatCalendarDate(value);
  const rule = deadlineRules[kind];
  let state: DeadlineState;
  if (status === "submitted" || status === "completed") state = "inactive";
  else if (!(rule.active as readonly string[]).includes(status) || days === null) state = "unknown";
  else if (days < 0) state = "overdue";
  else if (days <= rule.window) state = "upcoming";
  else state = "later";

  const countdown = days === null || state === "inactive" || state === "unknown"
    ? null
    : days < 0 ? `已过期 ${Math.abs(days)} 天` : days === 0 ? "今天截止" : `还有 ${days} 天`;
  return { days, dateLabel, state, countdown };
}
