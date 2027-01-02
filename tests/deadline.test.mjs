import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { transformWithEsbuild } from "vite";
const source = new URL("../src/lib/deadline.ts", import.meta.url);
const { code } = await transformWithEsbuild(await readFile(source, "utf8"), source.pathname);
const { calendarDaysUntil, formatCalendarDate, deadlineInfo } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);

test("date-only countdown uses local calendar days at any hour", () => {
  for (const hour of [0, 1, 12, 23]) {
    const now = new Date(2027, 0, 2, hour, 30);
    assert.equal(calendarDaysUntil("2027-01-01", now), -1);
    assert.equal(calendarDaysUntil("2027-01-02", now), 0);
    assert.equal(calendarDaysUntil("2027-01-03", now), 1);
    assert.equal(calendarDaysUntil("2027-02-01", now), 30);
  }
});

test("calendar arithmetic crosses DST, month/year, and leap day", () => {
  assert.equal(calendarDaysUntil("2027-03-15", new Date(2027, 2, 13, 23)), 2);
  assert.equal(calendarDaysUntil("2027-11-08", new Date(2027, 10, 6, 23)), 2);
  assert.equal(calendarDaysUntil("2028-01-01", new Date(2027, 11, 31, 23)), 1);
  assert.equal(calendarDaysUntil("2028-03-01", new Date(2028, 1, 28, 23)), 2);
});

test("invalid dates never become NaN or misleading countdowns", () => {
  for (const value of [undefined, null, "", "bad", "2027-02-29", "2027-04-31", "2027-13-01", "2027-1-02", "2027-01-02T00:00:00Z", "0000-01-01"]) {
    assert.equal(calendarDaysUntil(value, new Date(2027, 0, 2)), null);
    const info = deadlineInfo(value, "pending", "recommendation", new Date(2027, 0, 2));
    assert.equal(info.state, "unknown");
    assert.equal(info.countdown, null);
    assert.equal(info.dateLabel, value ? "日期待核实" : "未设置");
  }
  assert.equal(formatCalendarDate("2028-02-29"), "2028年02月29日");
});

test("only actionable applications within inclusive 30 calendar days count", () => {
  const now = new Date(2027, 0, 2, 22);
  for (const [value, status, state] of [
    ["2027-01-02", "not_started", "upcoming"],
    ["2027-02-01", "in_progress", "upcoming"],
    ["2027-02-02", "in_progress", "later"],
    ["2027-01-01", "not_started", "overdue"],
    ["2027-01-02", "submitted", "inactive"],
    ["2027-01-01", "completed", "inactive"],
    ["2027-01-03", "other", "unknown"],
  ]) assert.equal(deadlineInfo(value, status, "application", now).state, state);
  assert.equal(deadlineInfo("2027-01-02", "not_started", "application", now).countdown, "今天截止");
  assert.equal(deadlineInfo("2027-01-01", "not_started", "application", now).countdown, "已过期 1 天");
  assert.equal(deadlineInfo("2027-01-01", "completed", "application", now).countdown, null);
  assert.equal(deadlineInfo("2027-01-03", "other", "application", now).countdown, null);
});

test("recommendations count only pending/requested records within inclusive two weeks", () => {
  const now = new Date(2027, 0, 2, 20);
  for (const [date, status, state] of [
    ["2027-01-16", "requested", "upcoming"],
    ["2027-01-02", "pending", "upcoming"],
    ["2027-01-17", "pending", "later"],
    ["2027-01-01", "requested", "overdue"],
    ["2027-01-03", "submitted", "inactive"],
    ["2027-01-03", "completed", "inactive"],
  ]) assert.equal(deadlineInfo(date, status, "recommendation", now).state, state);
});
