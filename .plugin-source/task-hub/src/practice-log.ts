import { addDays, type DayEntry } from "./insight";
import { cleanListName } from "./model";
import type { FocusSession } from "./diary";
import { formatEst } from "./parse";
import { fallsOn, formatSchedule, nearest, parseSchedule, type Schedule } from "./schedule";

/** Practices repeat, so they're counted, not finished. Pure logic; each routine's own note is the only store. */
export interface Practice {
  name: string;
  minutes: number;
  from: string;
  to: string;
  /** Sessions wanted between from and to. */
  goal: number;
  schedule: Schedule;
  why: string;
}

export interface Session {
  date: string;
  name: string;
  minutes: number;
}

/** The lines of the one Practice note that held everything before 1.27. */
const PRACTICE = /^- (.+?)(?: \[kind:: [^\]]+\])? \[mins:: (\d+)\] \[from:: (\d{4}-\d{2}-\d{2})\] \[to:: (\d{4}-\d{2}-\d{2})\] \[goal:: (\d+)\](?: \[on:: ([^\]]+)\])?(?: \[why:: ([^\]]*)\])?\s*$/;
const SESSION = /^- (\d{4}-\d{2}-\d{2}) \[did:: ([^\]]+)\] \[mins:: (\d+)\]/;

/** The end date of a daily routine: it has none. */
export const FOREVER = "9999-12-31";
export const isRitual = (p: Practice): boolean => p.to === FOREVER;

export const practiceName = cleanListName;

export interface PracticeBook {
  practices: Practice[];
  sessions: Session[];
}

/** One routine, as the notes before 1.27 knew it. */
export interface OldRecords {
  practices: Practice[];
  /** One total a day, and anything you wrote after it. */
  sessions: (Session & { words: string })[];
  timed: FocusSession[];
}

function parseOld(line: string): { practice: Practice } | { session: Session & { words: string } } | null {
  const s = SESSION.exec(line);
  if (s) return { session: { date: s[1] ?? "", name: (s[2] ?? "").trim(), minutes: Number(s[3]), words: line.replace(SESSION, "").trim() } };
  const p = PRACTICE.exec(line);
  const schedule = p ? parseSchedule(p[6]) : null;
  if (!p || schedule === null) return null;
  return { practice: { name: (p[1] ?? "").trim(), minutes: Number(p[2]), from: p[3] ?? "", to: p[4] ?? "", goal: Number(p[5]), schedule, why: (p[7] ?? "").trim() } };
}

/** Everything in the old notes, by routine. `clean` = how the Focus Log wrote a name. */
export function oldRecords(text: string, focus: readonly FocusSession[], clean: (name: string) => string): Map<string, OldRecords> {
  const out = new Map<string, OldRecords>();
  const of = (name: string): OldRecords => {
    const r = out.get(name) ?? { practices: [], sessions: [], timed: [] };
    out.set(name, r);
    return r;
  };
  for (const line of text.split(/\r?\n/)) {
    const r = parseOld(line);
    if (r === null) continue;
    if ("practice" in r) of(r.practice.name).practices.push(r.practice);
    else of(r.session.name).sessions.push(r.session);
  }
  for (const s of focus) if (s.ritual) of([...out.keys()].find((n) => clean(n) === s.name) ?? s.name).timed.push(s);
  return out;
}

/** The old note without those lines. Everything else in it is yours. */
export function withoutOldRecords(text: string): string {
  const all = text.split("\n");
  const kept = all.filter((l) => parseOld(l.trimEnd()) === null);
  if (kept.length === all.length) return text;
  // Their two headings go as well, unless something of yours is under them.
  const empty = (i: number): boolean => {
    const next = kept.findIndex((l, n) => n > i && l.trim() !== "");
    return next < 0 || /^#{1,2} /.test(kept[next] ?? "");
  };
  const gone = new Set<number>();
  kept.forEach((l, i) => {
    if (!/^## (?:practising|log)\s*$/i.test(l) || !empty(i)) return;
    for (let n = i; n < kept.length && (n === i || (kept[n] ?? "").trim() === ""); n++) gone.add(n);
  });
  return `${kept.filter((_, i) => !gone.has(i)).join("\n").trimEnd()}\n`;
}

export const activePractices = (b: PracticeBook, today: string): Practice[] => b.practices.filter((p) => p.from <= today && p.to >= today);

/** The latest day it was due, on or before `day`. Null before its first turn. */
export function lastDue(p: Practice, day: string): string | null {
  const due = nearest(p.schedule, day, -1);
  return due >= p.from ? due : null;
}

export const nextDue = (p: Practice, after: string): string => nearest(p.schedule, addDays(after, 1), 1);

/** Done any day from its due day until its next turn: late still counts. */
export function doneFor(b: PracticeBook, p: Practice, due: string): boolean {
  const next = nextDue(p, due);
  return b.sessions.some((s) => s.name === p.name && s.date >= due && s.date < next);
}

/** Is there something to do for it today? Once done, it rests until its next turn. */
export function isDue(b: PracticeBook, p: Practice, today: string): boolean {
  const due = lastDue(p, today);
  return due !== null && !doneFor(b, p, due);
}

/** How many turns it has from its first day to its last. */
export function turns(s: Schedule, from: string, to: string): number {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (fallsOn(s, d)) n += 1;
  return n;
}

export interface Tally {
  /** Different days practised in this challenge, so two sessions in a day don't hide a missed one. */
  days: number;
  minutes: number;
  today: Session | null;
  missedYesterday: boolean;
}

export function tally(b: PracticeBook, p: Practice, today: string): Tally {
  const mine = b.sessions.filter((s) => s.name === p.name && s.date >= p.from && s.date <= p.to);
  const dates = new Set(mine.map((s) => s.date));
  const yesterday = addDays(today, -1);
  return {
    days: dates.size,
    minutes: mine.reduce((n, s) => n + s.minutes, 0),
    today: mine.find((s) => s.date === today) ?? null,
    missedYesterday: p.schedule.kind === "daily" && yesterday >= p.from && !dates.has(yesterday),
  };
}

export interface Discipline {
  kept: number;
  promised: number;
  /** null until something was promised. */
  percent: number | null;
}

/**
 * Discipline = promises kept ÷ promises made, over `days` days ending yesterday (today isn't over).
 * A promise is a task in a saved day plan, or one turn of an active practice.
 */
export function discipline(b: PracticeBook, plans: readonly DayEntry[], end: string, days: number): Discipline {
  const from = addDays(end, 1 - days);
  let kept = 0;
  let promised = 0;
  for (const e of plans) {
    if (e.date < from || e.date > end) continue;
    kept += e.done;
    promised += e.done + e.slipped.length;
  }
  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    for (const p of activePractices(b, day)) {
      const due = lastDue(p, day);
      if (due === null) continue;
      const done = doneFor(b, p, due);
      if (done && due === day) {
        kept += 1;
        promised += 1;
      } else if (!done && fallsOn(p.schedule, addDays(day, 1))) {
        // Not done, and its next turn is tomorrow: only now is the promise broken.
        promised += 1;
      }
    }
  }
  return { kept, promised, percent: promised === 0 ? null : Math.round((kept / promised) * 100) };
}

/**
 * Focused minutes on tasks, by day, added up from the Focus Log. A day it knows nothing about keeps the total
 * its Day Log line has, from before there was a Focus Log.
 */
export function focusByDay(sessions: readonly FocusSession[], old: readonly DayEntry[]): { date: string; focus: number }[] {
  const days = new Map<string, number>();
  for (const s of sessions) if (!s.ritual) days.set(s.start.slice(0, 10), (days.get(s.start.slice(0, 10)) ?? 0) + s.minutes);
  for (const e of old) if (!days.has(e.date) && e.focus > 0) days.set(e.date, e.focus);
  return [...days].map(([date, focus]) => ({ date, focus }));
}

/** Focused minutes from `from` to `to`: the task timer plus every practice session. */
export function focusedMinutes(b: PracticeBook, days: readonly { date: string; focus: number }[], from: string, to: string): number {
  const inside = (d: string): boolean => d >= from && d <= to;
  return days.filter((e) => inside(e.date)).reduce((n, e) => n + e.focus, 0) + b.sessions.filter((s) => inside(s.date)).reduce((n, s) => n + s.minutes, 0);
}

/** The same practice, ended. Stopping on a day you already practised keeps that day. */
export function ended(p: Practice, today: string, didToday: boolean): Practice {
  const last = didToday ? today : addDays(today, -1);
  // Stopped on its first day without a session: a range that is never active.
  return { ...p, to: last };
}

const sameSchedule = (a: Schedule, b: Schedule): boolean => formatSchedule(a) === formatSchedule(b);
export const samePlan = (a: Practice, b: Practice): boolean => sameSchedule(a.schedule, b.schedule) && a.minutes === b.minutes && a.from === b.from && a.to === b.to && a.goal === b.goal;

/** One plan swapped for another, or taken out. Throws when it has changed meanwhile. */
export function replacePlan(plans: readonly Practice[], from: Practice, to: Practice | null): Practice[] {
  const at = plans.findIndex((p) => samePlan(p, from));
  if (at < 0) throw new Error(`the plan of “${from.name}” has changed meanwhile. Try again.`);
  return plans.flatMap((p, i) => (i !== at ? [p] : to ? [to] : []));
}

/**
 * The plans of a routine after its details changed. New days that count from today leave the days before as they were:
 * the old plan ends yesterday and a new one begins. `always` = the old days were a mistake, so they never counted.
 */
export function editPlans(plans: readonly Practice[], from: Practice, to: Practice, today: string, always: boolean): Practice[] {
  // Ended before, and going on again: the time in between was a rest, not missed days.
  if (from.to < today && from.to >= from.from && to.to >= today && !always) return [...replacePlan(plans, from, from), { ...to, from: today }];
  if (sameSchedule(from.schedule, to.schedule) || always || from.from >= today || from.to < today) return replacePlan(plans, from, to);
  return [...replacePlan(plans, from, { ...from, to: addDays(today, -1) }), { ...to, from: today }];
}

/** One time a routine was done. */
export interface RoutineEntry {
  day: string;
  /** "HH:mm", or "" for a day added without one. */
  clock: string;
  /** "YYYY-MM-DD HH:mm" when it was timed; null when it was only ticked. */
  end: string | null;
  minutes: number;
  what: string;
  got: string;
}

/** Days it was due and not done, newest first. Today isn't over yet. */
export function missedDays(b: PracticeBook, name: string, today: string): string[] {
  const book: PracticeBook = { practices: b.practices.filter((p) => p.name === name), sessions: b.sessions.filter((s) => s.name === name) };
  const marks = linesBetween(book, "0000-01-01", "9999-12-31", today)[0]?.marks ?? new Map<string, DayMark>();
  return [...marks].filter(([, m]) => m === "missed").map(([d]) => d).sort().reverse();
}

export type DayMark = "done" | "missed" | "open";

export interface YearLine {
  name: string;
  schedule: Schedule | null;
  /** Each due day of the year so far. "open" can still be done, so it's neither kept nor missed. */
  marks: ReadonlyMap<string, DayMark>;
  done: number;
  missed: number;
  /** Done out of done and missed. Null until something was due. */
  percent: number | null;
  /** Most turns kept in a row. */
  best: number;
  /** Days with a session, the ones it wasn't due included. */
  days: number;
  minutes: number;
}

/** One year of every routine and practice, worked out from the log: nothing extra is written. */
export const yearLines = (b: PracticeBook, year: number, today: string): YearLine[] => linesBetween(b, `${year}-01-01`, `${year}-12-31`, today);

function linesBetween(b: PracticeBook, first: string, end: string, today: string): YearLine[] {
  const last = end < today ? end : today;
  const byName = new Map<string, Practice[]>();
  for (const p of b.practices) byName.set(p.name, [...(byName.get(p.name) ?? []), p]);
  // A routine whose line was deleted still has its days in the log.
  for (const s of b.sessions) if (!byName.has(s.name)) byName.set(s.name, []);
  const out: YearLine[] = [];
  for (const [name, runs] of byName) {
    const mine = b.sessions.filter((s) => s.name === name);
    const dates = new Set(mine.map((s) => s.date));
    const inYear = mine.filter((s) => s.date >= first && s.date <= end);
    const marks = new Map<string, DayMark>();
    for (const p of runs) {
      const to = p.to < last ? p.to : last;
      for (let d = p.from > first ? p.from : first; d <= to; d = addDays(d, 1)) {
        if (!fallsOn(p.schedule, d)) continue;
        const next = nextDue(p, d);
        let kept = false;
        for (let x = d; x < next && !kept; x = addDays(x, 1)) kept = dates.has(x);
        const mark: DayMark = kept ? "done" : next <= today || p.to < today ? "missed" : "open";
        // Ended and started again on one day: a kept turn wins.
        if (marks.get(d) !== "done") marks.set(d, mark);
      }
    }
    if (marks.size === 0 && inYear.length === 0) continue;
    const inOrder = [...marks.entries()].sort(([a], [z]) => a.localeCompare(z)).map(([, m]) => m);
    const done = inOrder.filter((m) => m === "done").length;
    const missed = inOrder.filter((m) => m === "missed").length;
    let run = 0;
    let best = 0;
    for (const m of inOrder) {
      if (m === "open") continue;
      run = m === "done" ? run + 1 : 0;
      best = Math.max(best, run);
    }
    out.push({ name, schedule: runs[runs.length - 1]?.schedule ?? null, marks, done, missed, percent: percentOf(done, missed), best, days: new Set(inYear.map((s) => s.date)).size, minutes: inYear.reduce((n, s) => n + s.minutes, 0) });
  }
  return out;
}

/** A routine's whole story, as lines for its own note. Empty before its first day. */
export function routineSummary(b: PracticeBook, name: string, today: string): string[] {
  const book: PracticeBook = { practices: b.practices.filter((p) => p.name === name), sessions: b.sessions.filter((s) => s.name === name) };
  const all = linesBetween(book, "0000-01-01", "9999-12-31", today)[0];
  if (!all) return [];
  const latest = [...book.practices].sort((a, z) => a.from.localeCompare(z.from)).pop();
  const active = latest !== undefined && latest.to >= today;
  const daily = all.schedule === null || all.schedule.kind === "daily";
  const unit = (n: number): string => (daily ? (n === 1 ? "day" : "days") : n === 1 ? "time" : "times");
  const dates = [...new Set(book.sessions.map((s) => s.date))].sort();
  const since = [...book.practices.map((p) => p.from), ...dates].sort()[0] ?? today;
  const open = [...all.marks.values()].filter((m) => m === "open").length;
  const run = active ? runNow(book, latest, today) : 0;
  const known = all.marks.size > 0;
  const join = (...bits: string[]): string => bits.filter((x) => x !== "").join(" · ");

  /** One month, or a whole year once it's over. */
  const part = (key: string): string => {
    const marks = [...all.marks].filter(([d]) => d.startsWith(key)).sort(([a], [z]) => a.localeCompare(z));
    const missed = marks.filter(([, m]) => m === "missed").map(([d]) => Number(d.slice(8)));
    const mine = book.sessions.filter((s) => s.date.startsWith(key));
    const minutes = mine.reduce((n, s) => n + s.minutes, 0);
    const done = marks.length > 0 ? marks.filter(([, m]) => m === "done").length : new Set(mine.map((s) => s.date)).size;
    return `- **${key}:** ${join(`${done} done`, missed.length === 0 ? "" : `${missed.length} missed${key.length === 7 ? ` (${missed.join(", ")})` : ""}`, minutes > 0 ? formatEst(minutes) : "")}`;
  };
  const year = today.slice(0, 4);
  const keys = new Set([...all.marks.keys(), ...dates].map((d) => (d.startsWith(year) ? d.slice(0, 7) : d.slice(0, 4))));

  return [
    ...(known ? [`- **Consistency:** ${all.percent === null ? "counts from the first one done or missed" : join(`${all.percent}%`, run > 0 ? `${run} ${unit(run)} in a row now` : "", `longest ${all.best}`)}`] : []),
    known
      ? `- **${daily ? "Days" : "Times due"}:** ${join(`${all.marks.size} in all since ${since}`, `${all.done} done`, `${all.missed} missed`, open > 0 ? `${open} can still be done` : "", all.days > all.done ? `done on ${all.days} days` : "", active || latest === undefined ? "" : `ended ${latest.to}`)}`
      : `- **Days:** ${all.days} done since ${since}`,
    `- **Time spent:** ${all.minutes > 0 ? join(`${formatEst(all.minutes)} in all`, `about ${formatEst(Math.max(1, Math.round(all.minutes / Math.max(1, dates.length))))} a day it was done`) : "none yet"}`,
    `- **Last done:** ${dates[dates.length - 1] ?? "not yet"}`,
    ...[...keys].sort().reverse().map(part),
  ];
}

/** Turns kept in a row up to now. Today still open doesn't break it. */
export function runNow(b: PracticeBook, p: Practice, today: string): number {
  let n = 0;
  for (let d = lastDue(p, today); d !== null; d = lastDue(p, addDays(d, -1))) {
    if (doneFor(b, p, d)) n += 1;
    else if (nextDue(p, d) <= today) break;
  }
  return n;
}

/** Never 100% with a missed day, and never 0% with a kept one. */
export function percentOf(done: number, missed: number): number | null {
  if (done + missed === 0) return null;
  const p = Math.round((done / (done + missed)) * 100);
  return missed > 0 && p === 100 ? 99 : done > 0 && p === 0 ? 1 : p;
}

/** The first year with a routine or a session. */
export const firstYear = (b: PracticeBook, today: string): number =>
  Math.min(Number(today.slice(0, 4)), ...b.practices.map((p) => Number(p.from.slice(0, 4))), ...b.sessions.map((s) => Number(s.date.slice(0, 4))));
