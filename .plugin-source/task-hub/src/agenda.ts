import { addDays } from "./insight";
import type { Goal, Project, Task, TaskPatch } from "./model";
import { activePractices, isDue, type Practice, type PracticeBook } from "./practice-log";
import { fallsOn } from "./schedule";

/** "do" = the day you planned a task. "due" = its deadline. A goal and a project have only a deadline. */
export type DayItem = { title: string; path: string } & ({ kind: "do" | "due"; task: Task } | { kind: "goal" | "project" });
export type DayKind = DayItem["kind"];

/** What can't move comes first. */
const ORDER: Record<DayKind, number> = { goal: 0, project: 1, due: 2, do: 3 };
export const KIND_WORD: Record<DayKind, string> = { goal: "Goal", project: "Project ends", due: "Deadline", do: "Planned" };

/** Every open task, goal and project under the days it belongs to. A task planned for its own deadline shows once, as the deadline. */
export function byDay(tasks: readonly Task[], goals: readonly Goal[] = [], projects: readonly Project[] = []): Map<string, DayItem[]> {
  const days = new Map<string, DayItem[]>();
  const put = (day: string | null, item: DayItem): void => {
    if (day !== null) days.set(day, [...(days.get(day) ?? []), item]);
  };
  const dated = new Set<string>();
  for (const g of goals) {
    put(g.deadline, { kind: "goal", title: g.title, path: g.path });
    dated.add(g.path);
  }
  for (const task of tasks) if (task.kind === "note") dated.add(task.path);
  // A project whose note is also a task or a goal is already here.
  for (const p of projects) if (!p.parked && p.notePath !== null && !dated.has(p.notePath)) put(p.deadline, { kind: "project", title: p.name, path: p.notePath });
  for (const task of tasks) {
    if (task.status !== "open" && task.status !== "now" && task.status !== "doing") continue;
    if (task.scheduled !== task.due) put(task.scheduled, { kind: "do", task, title: task.title, path: task.path });
    put(task.due, { kind: "due", task, title: task.title, path: task.path });
  }
  for (const items of days.values()) items.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.title.localeCompare(b.title));
  return days;
}

/** Routines and practices still to do on that day. The ones already done that day are part of what was done. */
export function ritualsOn(book: PracticeBook, day: string, today: string): Practice[] {
  const did = new Set(book.sessions.filter((s) => s.date === day).map((s) => s.name));
  return activePractices(book, day).filter((p) => !did.has(p.name) && (fallsOn(p.schedule, day) || (day === today && isDue(book, p, today))));
}

/** The next days that have something, from today on, up to `limit` tasks. */
export function comingUp(days: ReadonlyMap<string, readonly DayItem[]>, today: string, limit: number): { days: { day: string; items: DayItem[] }[]; more: number } {
  const out: { day: string; items: DayItem[] }[] = [];
  let room = limit;
  let more = 0;
  for (const day of [...days.keys()].filter((d) => d >= today).sort()) {
    const all = days.get(day) ?? [];
    const items = all.slice(0, room);
    room -= items.length;
    more += all.length - items.length;
    if (items.length > 0) out.push({ day, items });
  }
  return { days: out, more };
}

/** What a hover on the day says: "2 things. Deadline: Pay fee. Planned: Read chapter 2". */
export function dayWords(items: readonly DayItem[]): string {
  const names = (kind: DayKind): string => {
    const some = items.filter((i) => i.kind === kind).map((i) => i.title);
    const rest = some.length - 4;
    if (some.length === 0) return "";
    return `${KIND_WORD[kind]}: ${some.slice(0, 4).join(", ")}${rest > 0 ? ` and ${rest} more` : ""}`;
  };
  return [`${items.length} ${items.length === 1 ? "thing" : "things"}`, names("goal"), names("project"), names("due"), names("do")].filter((x) => x !== "").join(". ");
}

/** Is this day all right to plan the task for? */
export function checkDay(day: string, today: string, due: string | null): { ok: boolean; message: "none" | "past" | "late" | "" } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, message: "none" };
  if (day < today) return { ok: false, message: "past" };
  return { ok: true, message: due !== null && day > due ? "late" : "" };
}

/** Only what changed. A new day to do it also takes the task off Do now, so it waits for that day. */
export function datesPatch(task: Pick<Task, "scheduled" | "due">, scheduled: string | null, due: string | null): TaskPatch {
  return {
    ...(scheduled === task.scheduled ? {} : scheduled === null ? { scheduled } : { status: "open" as const, scheduled }),
    ...(due === task.due ? {} : { due }),
  };
}

/** Six weeks of days, whole weeks, holding the month of `day`. `weekStart`: 0 = Sunday. */
export function monthDays(day: string, weekStart: number): string[] {
  const first = `${day.slice(0, 7)}-01`;
  const back = (new Date(`${first}T00:00:00Z`).getUTCDay() - weekStart + 7) % 7;
  const start = addDays(first, -back);
  const all = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  // No empty last week.
  return all.slice(0, (all[35] ?? "").slice(0, 7) === first.slice(0, 7) ? 42 : 35);
}

/** The same day in another month, or that month's last day. */
export function addMonths(day: string, by: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - 1 + by + 1, 0));
  last.setUTCDate(Math.min(d, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

export const nextDay = (today: string): string => addDays(today, 1);
