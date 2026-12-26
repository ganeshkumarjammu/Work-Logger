import { PRIORITIES, type Project, type Task } from "./model";

/** Pure planning logic: no Obsidian imports, so it runs under plain `node --test`. All dates are YYYY-MM-DD. */

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export function byPriorityThenDue(a: Task, b: Task): number {
  const p = PRIORITIES[b.priority].rank - PRIORITIES[a.priority].rank;
  if (p !== 0) return p;
  if (a.due !== b.due) return a.due === null ? 1 : b.due === null ? -1 : a.due.localeCompare(b.due);
  return b.mtime - a.mtime;
}

/** The day a task asks for attention: the day you planned it, or else its deadline. */
export const dayOf = (t: Task): string | null => t.scheduled ?? t.due;

/** An open task that has waited longer than `staleDays`. A date restarts the wait: it counts from the later one. */
export function isStale(t: Task, today: string, staleDays: number): boolean {
  if (t.status !== "open") return false;
  const dates = [t.due, t.scheduled].filter((d): d is string => d !== null).sort();
  return daysBetween(dates[dates.length - 1] ?? t.bornOn, today) > staleDays;
}

const arrived = (day: string | null, today: string): boolean => day !== null && day <= today;

/**
 * Taking a task off today. The deadline stays as it is; if it has arrived, the task is planned for tomorrow,
 * or it would jump straight back in.
 */
export function notToday(t: Task, today: string): { status: "open"; scheduled: string | null } {
  if (arrived(t.due, today)) return { status: "open", scheduled: addDays(today, 1) };
  return { status: "open", scheduled: arrived(t.scheduled, today) ? null : t.scheduled };
}

/** Marked "In progress" but never focused on: a label, not work under way. */
export const isIdle = (t: Task): boolean => t.status === "doing" && t.why === null && t.spentMinutes === null;

/**
 * What today is made of: focused work, what you planned for today, "Do now" tasks, then due or overdue ones. Tasks merely left "In progress"
 * (never focused on) come last, so a pile of them can't hide what you picked. Old tasks wait in Review instead.
 */
export function todayTasks(tasks: readonly Task[], today: string, staleDays: number): Task[] {
  const rank = (t: Task): number => (t.status === "doing" && !isIdle(t) ? 0 : t.scheduled === today ? 1 : t.status === "now" ? 2 : isIdle(t) ? 4 : 3);
  return tasks
    .filter((t) => t.status === "doing" || t.status === "now" || (t.status === "open" && arrived(dayOf(t), today) && !isStale(t, today, staleDays)))
    .sort((a, b) => rank(a) - rank(b) || byPriorityThenDue(a, b));
}

/** The few open tasks worth offering: due within a week first, then priority, then tasks that serve a project. */
export function suggestions(tasks: readonly Task[], today: string, staleDays: number, limit: number): Task[] {
  const week = addDays(today, 7);
  const soon = (t: Task): number => (t.due !== null && t.due <= week ? 0 : 1);
  return tasks
    .filter((t) => t.status === "open" && !arrived(t.due, today) && t.scheduled === null && !isStale(t, today, staleDays))
    .sort((a, b) => soon(a) - soon(b) || PRIORITIES[b.priority].rank - PRIORITIES[a.priority].rank || Number(b.project !== null) - Number(a.project !== null) || byPriorityThenDue(a, b))
    .slice(0, limit);
}

// ---------- estimates ----------

export interface Pace {
  /** Real time ÷ estimated time. 1.5 = things take half as long again as you think. */
  ratio: number;
  /** How many finished tasks it's based on. */
  samples: number;
  measured: boolean;
}

/** Used until there are enough finished tasks with both an estimate and focus time. */
export const DEFAULT_PACE = 1.5;
export const MIN_PACE_SAMPLES = 3;

export function pace(tasks: readonly Task[]): Pace {
  let est = 0;
  let spent = 0;
  let samples = 0;
  for (const t of tasks) {
    if (t.status !== "done" || !t.estMinutes || !t.spentMinutes) continue;
    est += t.estMinutes;
    spent += t.spentMinutes;
    samples += 1;
  }
  if (samples < MIN_PACE_SAMPLES || est === 0) return { ratio: DEFAULT_PACE, samples, measured: false };
  return { ratio: Math.min(5, Math.max(0.5, spent / est)), samples, measured: true };
}

export interface Load {
  /** Your estimate, minus focus time already spent. */
  planned: number;
  /** The same, corrected by your pace. */
  likely: number;
  unestimated: number;
}

/** With `day` (free minutes), a task given in days adds at most one day: that's all it can take today. */
export function load(tasks: readonly Task[], p: Pace, day: number | null = null): Load {
  let planned = 0;
  let likely = 0;
  let unestimated = 0;
  for (const t of tasks) {
    if (!t.estMinutes) {
      unestimated += 1;
      continue;
    }
    const spent = t.spentMinutes ?? 0;
    const most = day !== null && t.estDays !== null ? day : Infinity;
    planned += Math.min(most, Math.max(0, t.estMinutes - spent));
    likely += Math.min(most, Math.max(0, t.estMinutes * p.ratio - spent));
  }
  return { planned: Math.round(planned), likely: Math.round(likely), unestimated };
}

// ---------- can it be done today? ----------

export type Fit =
  | { kind: "fits"; need: number; /** Minutes from now until it's finished, everything before it included. */ doneIn: number }
  | { kind: "part"; need: number; room: number }
  | { kind: "no"; need: number }
  | { kind: "over"; by: number }
  | { kind: "unset" };

/** Less room than this isn't worth starting in. */
const WORTH_STARTING = 10;

/** What a task still needs today, at your real pace. Null without an estimate. A task given in days needs at most one day of it. */
export function needToday(t: Task, p: Pace, day: number): number | null {
  if (!t.estMinutes) return null;
  const need = Math.max(0, Math.round(t.estMinutes * p.ratio) - (t.spentMinutes ?? 0));
  return t.estDays !== null ? Math.min(day, need) : need;
}

/** Fills the time you have left with the tasks in their order. */
export function fits(tasks: readonly Task[], p: Pace, left: number, day: number): Fit[] {
  let used = 0;
  return tasks.map((t): Fit => {
    const need = needToday(t, p, day);
    if (need === null) return { kind: "unset" };
    if (need === 0) return { kind: "over", by: Math.max(0, (t.spentMinutes ?? 0) - (t.estMinutes ?? 0)) };
    const room = Math.max(0, left - used);
    used += need;
    if (need <= room) return { kind: "fits", need, doneIn: used };
    return room >= WORTH_STARTING ? { kind: "part", need, room } : { kind: "no", need };
  });
}

/** Free time not used yet, but never more than what's left before your day ends. */
export const timeLeft = (free: number, done: number, untilDayEnd: number): number => Math.max(0, Math.min(free - done, untilDayEnd));

/** Backward planning: what a deadline costs per week, at your real pace. */
export interface DeadlineLoad extends Load {
  daysLeft: number;
  perWeek: number;
}

export function deadlineLoad(p: Project, today: string, yourPace: Pace): DeadlineLoad | null {
  if (!p.deadline) return null;
  const left = p.tasks.filter((t) => t.status === "open" || t.status === "now" || t.status === "doing");
  const l = load(left, yourPace);
  const daysLeft = daysBetween(today, p.deadline);
  return { ...l, daysLeft, perWeek: Math.round(l.likely / Math.max(1, daysLeft / 7)) };
}

// ---------- review ----------

const FILLER = new Set(["a", "an", "and", "the", "to", "of", "for", "in", "on", "my", "it"]);

/** "Update SLP tracker" and "slp tracker update" get the same key, so repeats can be cleared together. */
export function similarKey(title: string): string {
  const words = title.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return [...new Set(words.filter((w) => !FILLER.has(w)))].sort().join(" ");
}

export function reviewQueue(tasks: readonly Task[], today: string, staleDays: number): Task[] {
  return tasks
    .filter((t) => isStale(t, today, staleDays))
    .sort((a, b) => a.bornOn.localeCompare(b.bornOn) || a.path.localeCompare(b.path) || lineOf(a) - lineOf(b));
}

const lineOf = (t: Task): number => (t.kind === "inline" ? t.line : -1);

// ---------- day log ----------

export const SLIP_REASONS = ["too big", "ran out of time", "interrupted", "avoided it", "waiting on someone"] as const;
export type SlipReason = (typeof SLIP_REASONS)[number] | "no reason given";

export interface DayEntry {
  date: string;
  done: number;
  slipped: SlipReason[];
  correction: string;
  /** Minutes of focus timer on tasks that day. Practice minutes live in the practice note. */
  focus: number;
}

const isReason = (s: string): s is SlipReason => s === "no reason given" || (SLIP_REASONS as readonly string[]).includes(s);

/** One readable line per day. The fields are Dataview-style, so any dashboard can query them. */
export function formatDay(e: DayEntry): string {
  const correction = e.correction.replace(/[[\]()\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  return `- ${e.date} [done:: ${e.done}] [slipped:: ${e.slipped.join(", ")}] [correction:: ${correction}]${e.focus > 0 ? ` [focus:: ${e.focus}]` : ""}`;
}

export function parseDay(line: string): DayEntry | null {
  const m = /^- (\d{4}-\d{2}-\d{2}) \[done:: (\d+)\] \[slipped:: ([^\]]*)\] \[correction:: ([^\]]*)\](?: \[focus:: (\d+)\])?\s*$/.exec(line);
  if (!m) return null;
  const slipped = (m[3] ?? "").split(",").map((s) => s.trim()).filter((s) => s.length > 0).map((s): SlipReason => (isReason(s) ? s : "no reason given"));
  return { date: m[1] ?? "", done: Number(m[2]), slipped, correction: (m[4] ?? "").trim(), focus: Number(m[5] ?? 0) };
}

export function parseLog(text: string): DayEntry[] {
  return text
    .split(/\r?\n/)
    .map(parseDay)
    .filter((e): e is DayEntry => e !== null)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Replaces that day's line, or adds it after the last non-blank line. */
export function upsertDay(text: string, e: DayEntry): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => parseDay(l)?.date === e.date);
  if (at >= 0) {
    lines[at] = formatDay(e);
    return lines.join(eol);
  }
  return `${text.replace(/\s*$/, "")}${eol}${formatDay(e)}${eol}`;
}

export interface Pattern {
  days: number;
  done: number;
  slipped: number;
  topReason: SlipReason | null;
  topCount: number;
}

/** The repeated mistake, from the last `days` days of logs. */
export function pattern(entries: readonly DayEntry[], today: string, days: number): Pattern {
  const from = addDays(today, -days);
  const recent = entries.filter((e) => e.date >= from && e.date <= today);
  const counts = new Map<SlipReason, number>();
  let done = 0;
  let slipped = 0;
  for (const e of recent) {
    done += e.done;
    slipped += e.slipped.length;
    for (const r of e.slipped) if (r !== "no reason given") counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  const top = [...counts].sort((a, b) => b[1] - a[1])[0];
  return { days: recent.length, done, slipped, topReason: top?.[0] ?? null, topCount: top?.[1] ?? 0 };
}

/** The fix that matches the reason. */
export const FIX_FOR: Record<SlipReason, string> = {
  "too big": "Cut it to a piece you can finish in 30 minutes.",
  "ran out of time": "Plan fewer things, or give each one more time.",
  interrupted: "Give it a protected slot, phone in another room.",
  "avoided it": "Do it first, for 10 minutes only.",
  "waiting on someone": "Ask them today, and plan something else.",
  "no reason given": "Name the reason tonight. That's how the pattern shows.",
};
