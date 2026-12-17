import { moment } from "obsidian";
import { PRIORITIES, type Task } from "./model";

export interface DayCount {
  date: string;
  count: number;
}

export interface Momentum {
  today: number;
  target: number;
  /** Days in a row with at least one finished task, up to today (or yesterday, while today is still open). */
  streak: number;
  /** True when the streak still needs a finished task today to keep going. */
  streakAtRisk: boolean;
  week: DayCount[];
}

const iso = (d: moment.Moment): string => d.format("YYYY-MM-DD");
const isWeekend = (d: moment.Moment): boolean => d.isoWeekday() >= 6;

/** Counts finished tasks per day from the dates written in your notes (✅ / completion / done). */
export function momentum(tasks: readonly Task[], target: number, now = moment()): Momentum {
  const perDay = new Map<string, number>();
  for (const t of tasks) {
    if (t.status === "done" && t.completedOn) perDay.set(t.completedOn, (perDay.get(t.completedOn) ?? 0) + 1);
  }
  const count = (d: moment.Moment): number => perDay.get(iso(d)) ?? 0;
  const todayCount = count(now);

  // weekends never break a streak; they add to it when you do finish something
  let streak = 0;
  const day = now.clone();
  if (todayCount === 0) day.subtract(1, "day");
  for (let i = 0; i < 3660; i++) {
    const c = count(day);
    if (c > 0) streak += 1;
    else if (!isWeekend(day)) break;
    day.subtract(1, "day");
  }

  const week: DayCount[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = now.clone().subtract(i, "days");
    week.push({ date: iso(d), count: count(d) });
  }
  return { today: todayCount, target, streak, streakAtRisk: todayCount === 0 && streak > 0, week };
}

/**
 * The one task to do next, so you don't have to decide: what is already started, then Do now, then what is
 * overdue or due today, then by priority, then the smallest estimate (a quick win builds momentum).
 */
export function upNext(tasks: readonly Task[], today: string): Task | null {
  const live = tasks.filter((t) => t.status === "doing" || t.status === "now" || t.status === "open");
  const stage = (t: Task): number => (t.status === "doing" ? 0 : t.status === "now" ? 1 : t.due !== null && t.due <= today ? 2 : 3);
  return (
    [...live].sort(
      (a, b) =>
        stage(a) - stage(b) ||
        PRIORITIES[b.priority].rank - PRIORITIES[a.priority].rank ||
        (a.due ?? "9999").localeCompare(b.due ?? "9999") ||
        (a.estMinutes ?? 999) - (b.estMinutes ?? 999),
    )[0] ?? null
  );
}

const PRAISE = [
  "Done. One less thing on your mind.",
  "Ticked off. Nice.",
  "That's progress you can see.",
  "Another one down.",
  "Good work. Momentum is building.",
  "Finished. Take a breath, then the next one.",
] as const;

/** A short, varied message: the same words every time stop meaning anything. */
export function cheer(m: Momentum): string {
  if (m.today === m.target) return `🎯 Daily target reached: ${m.today} of ${m.target}. Anything more is a bonus.`;
  const base = PRAISE[Math.floor(Math.random() * PRAISE.length)] ?? PRAISE[0];
  if (m.today < m.target) return `✔ ${base} ${m.today} of ${m.target} today.`;
  return `✔ ${base} ${m.today} today, ${m.today - m.target} past your target.`;
}
