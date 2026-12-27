import { eolOf, insertUnderHeading, outsideCode } from "../../shared/sections";
import { addDays } from "./insight";
import { routineLines, sortTimes, splitSaid, tickInNote, withDayNote, type RoutineLines } from "./note-log";
import { formatEst, minutesOf } from "./parse";
import { FOREVER, turns, type OldRecords, type Practice, type PracticeBook, type RoutineEntry, type Session } from "./practice-log";
import { formatSchedule, parseSchedule } from "./schedule";
import { lastAnswer } from "./skill";
import type { FocusSession } from "./diary";

/** A routine's own note is its only record: the plan at the top, every time in the log. Pure: text in, text out. */
export interface RoutineFile {
  name: string;
  /** Oldest first. More than one when its days were changed, or it was ended and taken up again. */
  plans: Practice[];
  lines: RoutineLines;
  /** Your last answer to "What will help me next time?" */
  next: string | null;
  /** A plan line that can't be read, as written. Told, never guessed. */
  unread: string | null;
}

const PLAN = /^\*\*Plan:\*\* (.+)$/;
const PARTS = /^(\d+h(?: \d+m)?|\d+m) · (.+?) · (\d{4}-\d{2}-\d{2}) → (\d{4}-\d{2}-\d{2}|no end)(?: · goal (\d+))?$/;
const WHY = /^\*\*Why:\*\* (.*)$/;
/** Versions before 1.27 pointed to a second note here. */
const RECORD = /^\*\*Record:\*\* /;
const TYPE = /^type:\s*["']?(?:routine|ritual)["']?\s*$/;

/** 80%: a goal of every single day breaks on the first bad one. */
export const usualGoal = (p: Pick<Practice, "schedule" | "from" | "to">): number =>
  Math.max(1, Math.round(turns(p.schedule, p.from, p.to === FOREVER ? addDays(p.from, 29) : p.to) * 0.8));

/** "**Plan:** 10m · Sat · 2026-12-26 → 2027-12-25 · goal 42" */
export const formatPlan = (p: Practice): string =>
  `**Plan:** ${formatEst(p.minutes)} · ${formatSchedule(p.schedule) ?? "every day"} · ${p.from} → ${p.to === FOREVER ? "no end" : `${p.to} · goal ${p.goal}`}`;

function parsePlan(line: string, name: string, why: string): Practice | null {
  const m = PARTS.exec(line.trim());
  if (!m) return null;
  const days = (m[2] ?? "").trim().toLowerCase();
  const schedule = parseSchedule(days === "every day" || days === "daily" ? undefined : days);
  const minutes = minutesOf(m[1] ?? "");
  if (schedule === null || minutes < 1) return null;
  const when = { from: m[3] ?? "", to: m[4] === "no end" ? FOREVER : (m[4] ?? ""), schedule };
  return { name, minutes, ...when, goal: m[5] === undefined || when.to === FOREVER ? usualGoal(when) : Number(m[5]), why };
}

/** A name without the characters a file can't have. */
export const fileNameOf = (name: string): string => name.replace(/[\\/:*?"<>|#^[\]]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "") || "Routine";

/** Null when this isn't a routine's note. */
export function parseRoutine(text: string, basename: string): RoutineFile | null {
  const all = text.split(/\r?\n/);
  const open = outsideCode(all);
  const body = all.filter((_, i) => open[i] === true);
  const close = all[0]?.trim() === "---" ? all.findIndex((l, i) => i > 0 && l.trim() === "---") : -1;
  const written = body.flatMap((l) => PLAN.exec(l)?.[1] ?? []);
  if (written.length === 0 && !all.slice(0, Math.max(0, close)).some((l) => TYPE.test(l))) return null;
  // The file's name decides; the title only adds what a file's name can't hold ("Read/write").
  const title = body.flatMap((l) => /^# (.+)$/.exec(l)?.[1]?.trim() ?? [])[0];
  const name = title !== undefined && fileNameOf(title) === basename ? title : basename;
  const why = body.flatMap((l) => WHY.exec(l)?.[1]?.trim() ?? [])[0] ?? "";
  const plans = written.map((l) => parsePlan(l, name, why));
  return {
    name,
    plans: plans.filter((p): p is Practice => p !== null).sort((a, z) => a.from.localeCompare(z.from)),
    lines: routineLines(text),
    next: lastAnswer(text),
    unread: written[plans.indexOf(null)] ?? null,
  };
}

/** The plan lines, rewritten in one place under the reason. */
export function withPlans(text: string, plans: readonly Practice[]): string {
  const lines = text.split(/\r?\n/);
  const open = outsideCode(lines);
  const find = (test: RegExp): number => lines.findIndex((l, i) => open[i] === true && test.test(l));
  const is = (i: number): boolean => open[i] === true && (PLAN.test(lines[i] ?? "") || RECORD.test(lines[i] ?? ""));
  const first = lines.findIndex((_, i) => is(i));
  const why = find(WHY);
  const title = find(/^# \S/);
  const props = lines[0]?.trim() === "---" ? lines.findIndex((l, i) => i > 0 && l.trim() === "---") : -1;
  const at = first >= 0 ? first : why >= 0 ? why + 1 : title >= 0 ? title + 1 : props + 1;
  const fresh = plans.map(formatPlan);
  const alone = first < 0 && why < 0;
  const put = alone && fresh.length > 0 ? ["", ...fresh, ...((lines[at] ?? "").trim() === "" ? [] : [""])] : fresh;
  return [...lines.slice(0, at), ...put, ...lines.slice(at).filter((_, i) => !is(at + i))].join(eolOf(text));
}

/** Days with their minutes, as the counting needs them. */
export function daysOf(f: RoutineFile): Session[] {
  const days = new Map<string, number>();
  const add = (day: string, n: number): void => void days.set(day, (days.get(day) ?? 0) + n);
  for (const t of f.lines.timed) add(t.start.slice(0, 10), t.minutes);
  for (const [day, t] of f.lines.ticks) add(day, t.minutes);
  return [...days].sort(([a], [z]) => a.localeCompare(z)).map(([date, minutes]) => ({ date, name: f.name, minutes }));
}

export const bookOf = (files: readonly RoutineFile[]): PracticeBook => ({ practices: files.flatMap((f) => f.plans), sessions: files.flatMap(daysOf) });

/** Every time it was done, newest first. */
export function entriesOf(f: RoutineFile): RoutineEntry[] {
  return [
    ...f.lines.timed.map((t): RoutineEntry => ({ day: t.start.slice(0, 10), clock: t.start.slice(11), end: t.end, minutes: t.minutes, ...splitSaid(t.words) })),
    ...[...f.lines.ticks].map(([day, t]): RoutineEntry => ({ day, clock: t.clock, end: null, minutes: t.minutes, ...splitSaid(t.words) })),
  ].sort((a, z) => `${z.day} ${z.clock}`.localeCompare(`${a.day} ${a.clock}`));
}

/** As the calendar and the day's list need them. */
export const timedOf = (f: RoutineFile): FocusSession[] => f.lines.timed.map((t) => ({ start: t.start, end: t.end, minutes: t.minutes, name: f.name, ritual: true, note: null }));

// ---------- records from before 1.27 ----------

const totalOn = (text: string, day: string): number => {
  const { timed, ticks } = routineLines(text);
  return timed.reduce((n, t) => n + (t.start.startsWith(day) ? t.minutes : 0), 0) + (ticks.get(day)?.minutes ?? 0);
};

/** Puts what the old notes knew into the routine's note. What's already there stays as it is, so it can run twice. */
export function withOldRecords(text: string, basename: string, old: OldRecords, heading: string): string {
  const has = new Set(parseRoutine(text, basename)?.plans.map(formatPlan));
  const more = old.practices.filter((p) => !has.has(formatPlan(p)));
  let out = withPlans(text, [...(parseRoutine(text, basename)?.plans ?? []), ...more].sort((a, z) => a.from.localeCompare(z.from)));
  for (const s of old.timed) {
    if (routineLines(out).timed.some((t) => t.start === s.start)) continue;
    const end = s.end.startsWith(s.start.slice(0, 10)) ? s.end.slice(11) : s.end;
    out = insertUnderHeading(out, heading, `- ${s.start} → ${end} · ${formatEst(s.minutes)}`, "auto-newest");
  }
  for (const s of old.sessions) {
    // The day's total was the truth: what the timer didn't account for was ticked.
    const short = s.minutes - totalOn(out, s.date);
    if (short > 0) out = tickInNote(out, heading, s.date, "", (routineLines(out).ticks.get(s.date)?.minutes ?? 0) + short);
    if (s.words && !out.includes(s.words)) out = withDayNote(out, "## Notes", s.date, s.words);
  }
  return sortTimes(out);
}

/** Is every old record really in the note now? */
export function holdsOldRecords(text: string, basename: string, name: string, old: OldRecords): boolean {
  const f = parseRoutine(text, basename);
  if (f === null || f.name !== name) return false;
  const plans = new Set(f.plans.map(formatPlan));
  const starts = new Set(f.lines.timed.map((t) => t.start));
  return old.practices.every((p) => plans.has(formatPlan(p))) && old.timed.every((t) => starts.has(t.start)) && old.sessions.every((s) => totalOn(text, s.date) >= s.minutes && (s.words === "" || text.includes(s.words)));
}
