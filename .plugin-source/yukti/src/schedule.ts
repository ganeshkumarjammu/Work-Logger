import { addDays } from "./insight";

/**
 * When a routine comes round: every day, "Mon, Thu", "day 5" or "last day". Or without a day of its own:
 * "3 times a month" on any days, or "any day", which is only counted and never missed.
 */
export type Schedule = { kind: "daily" } | { kind: "week"; days: readonly number[] } | { kind: "month"; day: number } | Times | { kind: "any" };
export interface Times {
  kind: "times";
  times: number;
  per: "week" | "month";
}
/** Every month has room for these. */
export const MOST: Record<Times["per"], number> = { week: 7, month: 28 };

const timesWord = (s: Times): string => `${s.times === 1 ? "once" : s.times === 2 ? "twice" : `${s.times} times`} a ${s.per}`;

/** The week (from Monday) or the month a day is in. */
export function periodOf(per: Times["per"], day: string): { start: string; end: string } {
  if (per === "week") {
    const start = addDays(day, -((weekdayOf(day) + 6) % 7));
    return { start, end: addDays(start, 6) };
  }
  const start = `${day.slice(0, 7)}-01`;
  return { start, end: addDays(`${addDays(start, 31).slice(0, 7)}-01`, -1) };
}

/** 0 = Sunday, as in Date.getDay(). */
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
/** The 31st stands for "last day": in a shorter month it falls on that month's last day. */
export const LAST_DAY = 31;

const dayName = (n: number): string => WEEKDAYS[n] ?? "";
/** Monday first, the way a week is read. */
const inOrder = (days: readonly number[]): number[] => [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));

export function formatSchedule(s: Schedule): string | null {
  if (s.kind === "daily") return null;
  if (s.kind === "any") return "any day";
  if (s.kind === "times") return timesWord(s);
  if (s.kind === "week") return inOrder(s.days).map((d) => dayName(d).slice(0, 3)).join(", ");
  return s.day >= LAST_DAY ? "last day" : `day ${s.day}`;
}

/** Null when it isn't a schedule, so a typing mistake never turns quietly into "every day". */
export function parseSchedule(text: string | undefined): Schedule | null {
  if (text === undefined) return { kind: "daily" };
  const t = text.trim().toLowerCase();
  if (t === "any day") return { kind: "any" };
  const often = /^(?:(once|twice)|(\d{1,2}) times?) a (week|month)$/.exec(t);
  if (often) {
    const times = often[1] === "once" ? 1 : often[1] === "twice" ? 2 : Number(often[2]);
    const per = often[3] === "week" ? "week" : "month";
    return times >= 1 && times <= MOST[per] ? { kind: "times", times, per } : null;
  }
  if (t === "last day") return { kind: "month", day: LAST_DAY };
  const day = /^day (\d{1,2})$/.exec(t);
  if (day) {
    const n = Number(day[1]);
    return n >= 1 && n <= 31 ? { kind: "month", day: n } : null;
  }
  const days = t.split(/[\s,]+/).filter(Boolean).map((w) => (w.length >= 3 ? WEEKDAYS.findIndex((d) => d.toLowerCase().startsWith(w)) : -1));
  return days.length > 0 && !days.includes(-1) ? { kind: "week", days: inOrder(days) } : null;
}

const weekdayOf = (day: string): number => new Date(`${day}T00:00:00`).getDay();

/** Is it this very day's turn? Never for one without a day of its own. */
export function fallsOn(s: Schedule, day: string): boolean {
  if (s.kind === "times" || s.kind === "any") return false;
  if (s.kind === "daily") return true;
  if (s.kind === "week") return s.days.includes(weekdayOf(day));
  const lastOfMonth = addDays(day, 1).slice(8) === "01";
  const n = Number(day.slice(8));
  return n === s.day || (lastOfMonth && n < s.day);
}

/** The nearest scheduled day from `day` on (step 1) or back (step -1), that day included. One with days of its own comes round within 31 days. */
export function nearest(s: Schedule, day: string, step: 1 | -1): string {
  for (let i = 0; i <= 31; i++) {
    const d = addDays(day, i * step);
    if (fallsOn(s, d)) return d;
  }
  return day;
}

/** "a day", "every Monday and Thursday", "on day 5 of each month" */
export function describeSchedule(s: Schedule): string {
  if (s.kind === "any") return "whenever you do it";
  if (s.kind === "times") return timesWord(s);
  if (s.kind === "daily" || (s.kind === "week" && new Set(s.days).size === 7)) return "a day";
  if (s.kind === "month") return s.day >= LAST_DAY ? "on the last day of each month" : `on day ${s.day} of each month`;
  const names = inOrder(s.days).map(dayName);
  return `every ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1] ?? ""}` : (names[0] ?? "")}`;
}
