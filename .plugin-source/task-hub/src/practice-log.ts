import { addDays, type DayEntry } from "./insight";
import { cleanListName } from "./model";
import { formatEst } from "./parse";
import { fallsOn, formatSchedule, nearest, parseSchedule, type Schedule } from "./schedule";

/** Practices repeat, so they're counted, not finished. Pure logic; the note is the only store. */
export interface Practice {
  name: string;
  /** Older lines name a part of life here. New ones don't; an old one is kept as it is. */
  kind: string | null;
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

const PRACTICE = /^- (.+?)(?: \[kind:: ([^\]]+)\])? \[mins:: (\d+)\] \[from:: (\d{4}-\d{2}-\d{2})\] \[to:: (\d{4}-\d{2}-\d{2})\] \[goal:: (\d+)\](?: \[on:: ([^\]]+)\])?(?: \[why:: ([^\]]*)\])?\s*$/;
const SESSION = /^- (\d{4}-\d{2}-\d{2}) \[did:: ([^\]]+)\] \[mins:: (\d+)\]/;

/** The end date of a daily routine: it has none. */
export const FOREVER = "9999-12-31";
export const isRitual = (p: Practice): boolean => p.to === FOREVER;

export const practiceName = cleanListName;

export function formatPractice(p: Practice): string {
  const on = formatSchedule(p.schedule);
  return `- ${p.name}${p.kind === null ? "" : ` [kind:: ${p.kind}]`} [mins:: ${p.minutes}] [from:: ${p.from}] [to:: ${p.to}] [goal:: ${p.goal}]${on === null ? "" : ` [on:: ${on}]`}${p.why ? ` [why:: ${p.why}]` : ""}`;
}

export function formatSession(s: Session): string {
  return `- ${s.date} [did:: ${s.name}] [mins:: ${s.minutes}]`;
}

export interface PracticeBook {
  practices: Practice[];
  sessions: Session[];
}

export function parseBook(text: string): PracticeBook {
  const practices: Practice[] = [];
  const sessions: Session[] = [];
  for (const line of text.split(/\r?\n/)) {
    const s = SESSION.exec(line);
    if (s) {
      sessions.push({ date: s[1] ?? "", name: (s[2] ?? "").trim(), minutes: Number(s[3]) });
      continue;
    }
    const p = PRACTICE.exec(line);
    if (!p) continue;
    const schedule = parseSchedule(p[7]);
    if (schedule === null) continue;
    practices.push({
      name: (p[1] ?? "").trim(), kind: p[2] ?? null, minutes: Number(p[3]), from: p[4] ?? "", to: p[5] ?? "", goal: Number(p[6]), schedule, why: (p[8] ?? "").trim(),
    });
  }
  return { practices, sessions };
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

/** Focused minutes from `from` to `to`: the task timer plus every practice session. */
export function focusedMinutes(b: PracticeBook, days: readonly DayEntry[], from: string, to: string): number {
  const inside = (d: string): boolean => d >= from && d <= to;
  return days.filter((e) => inside(e.date)).reduce((n, e) => n + e.focus, 0) + b.sessions.filter((s) => inside(s.date)).reduce((n, s) => n + s.minutes, 0);
}

/** Adds, changes or (minutes = 0) removes that day's session. One session per practice per day. */
export function setSession(text: string, s: Session): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => {
    const m = SESSION.exec(l);
    return m?.[1] === s.date && m[2]?.trim() === s.name;
  });
  if (at >= 0) {
    if (s.minutes === 0) lines.splice(at, 1);
    // Anything you wrote after the fields stays.
    else lines[at] = `${formatSession(s)}${(lines[at] ?? "").replace(SESSION, "")}`;
    return lines.join(eol);
  }
  return s.minutes === 0 ? text : underHeading(lines, "log", "Log", formatSession(s), eol);
}

export function addPractice(text: string, p: Practice): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  return underHeading(text.split(/\r?\n/), "practising", "Practising", formatPractice(p), eol);
}

/** The same practice, ended. Stopping on a day you already practised keeps that day. */
export function ended(p: Practice, today: string, didToday: boolean): Practice {
  const last = didToday ? today : addDays(today, -1);
  // Stopped on its first day without a session: a range that is never active.
  return { ...p, to: last };
}

/** Swaps one practice line for another, exact match only. */
export function replacePractice(text: string, from: Practice, to: Practice): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => l.trimEnd() === formatPractice(from));
  if (at < 0) throw new Error(`“${from.name}” changed in the practice note. Try again.`);
  lines[at] = formatPractice(to);
  return lines.join(eol);
}

function underHeading(lines: string[], key: string, title: string, line: string, eol: string): string {
  const start = lines.findIndex((l) => l.replace(/^#+\s*/, "").trim().toLowerCase() === key && l.startsWith("#"));
  if (start < 0) return `${lines.join(eol).replace(/\s*$/, "")}${eol}${eol}## ${title}${eol}${eol}${line}${eol}`;
  let at = start;
  for (let i = start + 1; i < lines.length && !/^#{1,6}\s/.test(lines[i] ?? ""); i++) if (/^- /.test(lines[i] ?? "")) at = i;
  if (at === start) lines.splice(start + 1, 0, "", line);
  else lines.splice(at + 1, 0, line);
  return lines.join(eol);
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
