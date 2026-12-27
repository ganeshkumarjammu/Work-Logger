import type { Task } from "./model";
import type { PracticeBook } from "./practice-log";

/** One stretch of focus, as it really happened. Pure logic; the Focus Log note is the only store. */
export interface FocusSession {
  /** Local time, "YYYY-MM-DD HH:mm". */
  start: string;
  end: string;
  /** Can be less than end − start by a minute, from rounding. */
  minutes: number;
  name: string;
  ritual: boolean;
  /** The note the task lives in, without ".md". */
  note: string | null;
}

const STAMP = "\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}";
const LINE = new RegExp(`^- (${STAMP}) → (${STAMP}) · (\\d+) min · (.+?)( · (?:ritual|routine))?(?: · \\[\\[([^\\]|]+)(?:\\|[^\\]]*)?\\]\\])?\\s*$`);

/** Task and step together can be longer than one field. */
export const cleanName = (s: string): string => s.replace(/[[\]()\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);

/** Between a task and its step: "Release report › Draft intro › Find sources". */
export const STEP = " › ";
export const nameOf = (title: string, what: string): string => cleanName(what ? `${title}${STEP}${what}` : title);

/** What was done, without the task's own name. */
export const whatOf = (name: string, title: string): string => (name.startsWith(`${cleanName(title)}${STEP}`) ? name.slice(cleanName(title).length + STEP.length) : "");

const pad = (n: number): string => String(n).padStart(2, "0");

export function stamp(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatFocus(s: FocusSession): string {
  // A path with these characters can't be written as a plain link.
  const link = s.note && !/[#^|[\]]/.test(s.note) ? ` · [[${s.note}|${s.note.split("/").pop() ?? s.note}]]` : "";
  return `- ${s.start} → ${s.end} · ${s.minutes} min · ${cleanName(s.name)}${s.ritual ? " · routine" : ""}${link}`;
}

function parseFocus(line: string): FocusSession | null {
  const m = LINE.exec(line);
  return m ? { start: m[1] ?? "", end: m[2] ?? "", minutes: Number(m[3]), name: m[4] ?? "", ritual: m[5] !== undefined, note: m[6] ?? null } : null;
}

export const parseFocusLog = (text: string): FocusSession[] => text.split(/\r?\n/).map(parseFocus).filter((s): s is FocusSession => s !== null);

const same = (a: FocusSession, b: FocusSession): boolean => a.start === b.start && a.end === b.end && a.minutes === b.minutes && a.name === b.name && a.ritual === b.ritual && a.note === b.note;

/** Corrects one line, or removes it when `to` is null. Throws if the line has changed, so nothing else is ever touched. */
export function replaceFocus(text: string, from: FocusSession, to: FocusSession | null): string {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => {
    const s = parseFocus(l);
    return s !== null && same(s, from);
  });
  if (at < 0) throw new Error("That line in the Focus Log has changed. Open it again.");
  lines.splice(at, 1, ...(to ? [formatFocus(to)] : []));
  return lines.join("\n");
}

/** Routines were in this log before 1.27. */
export const withoutRoutines = (text: string): string => text.split("\n").filter((l) => parseFocus(l)?.ritual !== true).join("\n");

/** "2026-12-26 10:20" as local time. NaN when it isn't a real one. */
export const stampMs = (at: string): number => new Date(at.replace(" ", "T")).getTime();

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** "26 Dec", with the year only when it isn't this one. */
export function shortDate(at: string, thisYear: string): string {
  const year = at.slice(0, 4);
  return `${Number(at.slice(8, 10))} ${MONTHS[Number(at.slice(5, 7)) - 1] ?? ""}${year === thisYear ? "" : ` ${year}`}`;
}

/** A session on a step is named "Task › Step"; it still belongs to the task. */
export function belongs(s: FocusSession, t: Task): boolean {
  const title = cleanName(t.title);
  return !s.ritual && (s.name === title || s.name.startsWith(`${title}${STEP}`)) && (s.note === null || s.note === bare(t.path));
}

export const byStart = (a: FocusSession, b: FocusSession): number => a.start.localeCompare(b.start);

export const appendFocus = (text: string, s: FocusSession): string => `${text.trimEnd()}\n${/^- .*$/.test(text.trimEnd().split("\n").pop() ?? "") ? "" : "\n"}${formatFocus(s)}\n`;

export interface DiaryRow {
  /** "10:20–11:10", or null when it was ticked without the timer. */
  when: string | null;
  minutes: number | null;
  name: string;
  ritual: boolean;
  done: boolean;
  /** Path to open, without ".md". */
  note: string | null;
}

/** Is this row already written in the note as plain text? Then the block doesn't repeat it. */
export function isWritten(row: DiaryRow, text: string): boolean {
  const lines = text.split(/\r?\n/);
  // Day Logger may put its times in bold, italic or a code box.
  if (row.when !== null) return lines.some((l) => l.replace(/^- [`*_=]{0,2}/, "- ").startsWith(`- ${row.when?.slice(0, 5) ?? ""}-`));
  return lines.some((l) => /^- \d{2}:\d{2} (?:· )?✓ /.test(l) && l.includes(row.note?.split("/").pop() ?? row.name));
}

export interface Diary {
  rows: DiaryRow[];
  minutes: number;
  done: number;
}

const clock = (at: string): string => at.slice(11);

/** "10:20–11:10", or "23:40 – 27 Dec 00:20" when it ran past midnight. */
const span = (s: FocusSession): string =>
  s.start.slice(0, 10) === s.end.slice(0, 10) ? `${clock(s.start)}–${clock(s.end)}` : `${clock(s.start)} – ${shortDate(s.end, s.start.slice(0, 4))} ${clock(s.end)}`;

/** What happened on one day: timed work in order, then what was ticked without the timer. */
export function diary(date: string, sessions: readonly FocusSession[], book: PracticeBook, tasks: readonly Task[]): Diary {
  const day = sessions.filter((s) => s.start.startsWith(date)).sort(byStart);
  const finished = tasks.filter((t) => t.status === "done" && t.completedOn === date);
  // Every session counts, even one minute: on a bad day that minute is what keeps the habit.
  const work = day.filter((s) => !s.ritual);
  const practised = book.sessions.filter((s) => s.date === date);

  const timed: (DiaryRow & { at: string })[] = [];
  for (const s of work) timed.push({ at: s.start, when: span(s), minutes: s.minutes, name: s.name, ritual: false, done: false, note: s.note });
  const unticked: DiaryRow[] = [];
  for (const p of practised) {
    // The practice note has the day's real total; the log only adds when it was, if it was one sitting.
    const mine = day.filter((s) => s.ritual && s.name === cleanName(p.name));
    const one = mine.length === 1 ? mine[0] : undefined;
    const row: DiaryRow = { when: one ? span(one) : null, minutes: p.minutes, name: p.name, ritual: true, done: false, note: null };
    if (one) timed.push({ ...row, at: one.start });
    else unticked.push(row);
  }
  timed.sort((a, b) => a.at.localeCompare(b.at));

  const rows: DiaryRow[] = timed.map(({ at: _at, ...r }) => r);
  const extra: DiaryRow[] = [];
  for (const t of finished) {
    const last = work.filter((s) => belongs(s, t)).pop();
    const i = last ? timed.findIndex((r) => !r.ritual && r.at === last.start && r.name === last.name) : -1;
    const row = rows[i];
    if (row) rows[i] = { ...row, done: true };
    else extra.push({ when: null, minutes: null, name: t.title, ritual: false, done: true, note: bare(t.path) });
  }
  const all = [...rows, ...unticked, ...extra];
  return { rows: all, minutes: all.reduce((n, r) => n + (r.minutes ?? 0), 0), done: finished.length };
}

export const bare = (path: string): string => path.replace(/\.md$/, "");
