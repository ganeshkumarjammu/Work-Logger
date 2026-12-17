// Pure logic for the Work OS Logger. No Obsidian imports, so it can be tested on its own.

export interface TaskStat {
  mins: number;
  project: string;
}

export interface DayStat {
  total: number;
  sessions: number;
  meetingMins: number;
  byProject: Record<string, number>;
  byTask: Record<string, TaskStat>;
  byKind: Record<string, number>;
  done: string[];
}

/** What kind of time it was. Picked with one tap when the timer starts; written as the emoji on each log line. */
export const KINDS = [
  { id: "work", emoji: "🔨", label: "Doing the work" },
  { id: "learn", emoji: "📚", label: "Learning / research" },
  { id: "talk", emoji: "💬", label: "Messages and calls" },
  { id: "meeting", emoji: "📅", label: "Meeting" },
  { id: "plan", emoji: "🧭", label: "Planning" },
  { id: "admin", emoji: "📋", label: "Updates and admin" },
  { id: "interrupt", emoji: "⚡", label: "Interruption" },
] as const;
export type KindId = (typeof KINDS)[number]["id"];
export const INTERRUPTIONS = "Interruptions";

export function kindOf(id: string | undefined): (typeof KINDS)[number] {
  return KINDS.find((k) => k.id === id) ?? KINDS[0];
}

export type Days = Record<string, DayStat>;

export const NO_PROJECT = "No project";
export const MEETINGS = "Meetings";
const plain = (p: string): boolean => p === NO_PROJECT || p === MEETINGS;
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LEVEL_MINS = 600; // 10 focused hours per level

export function emptyDay(): DayStat {
  return { total: 0, sessions: 0, meetingMins: 0, byProject: {}, byTask: {}, byKind: {}, done: [] };
}

export function fmtDur(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  return r === 0 ? `${h}h` : `${h}h ${String(r).padStart(2, "0")}m`;
}

function toUTC(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(date: string, n: number): string {
  const dt = toUTC(date);
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday */
export function dow(date: string): number {
  return toUTC(date).getUTCDay();
}

/** Monday of the week containing `date`. */
export function weekStart(date: string): string {
  const d = dow(date);
  return addDays(date, d === 0 ? -6 : 1 - d);
}

function isWeekend(date: string): boolean {
  const d = dow(date);
  return d === 0 || d === 6;
}

/**
 * Consecutive days with logged time, ending today. A day with nothing logged
 * yet today does not break the streak; weekends are skipped when asked.
 */
export function streak(days: Days, today: string, skipWeekends: boolean): number {
  let count = 0;
  let d = today;
  for (let i = 0; i < 3700; i++) {
    const logged = (days[d]?.total ?? 0) > 0;
    if (logged) count++;
    else if (d === today) {
      /* today can still be saved */
    } else if (skipWeekends && isWeekend(d)) {
      /* rest day */
    } else break;
    d = addDays(d, -1);
  }
  return count;
}

export function sumRange(days: Days, start: string, nDays: number): number {
  let t = 0;
  for (let i = 0; i < nDays; i++) t += days[addDays(start, i)]?.total ?? 0;
  return t;
}

export function totalAll(days: Days): number {
  return Object.values(days).reduce((a, d) => a + (d.total ?? 0), 0);
}

export function level(totalMins: number): { level: number; into: number; need: number } {
  return {
    level: Math.floor(totalMins / LEVEL_MINS) + 1,
    into: totalMins % LEVEL_MINS,
    need: LEVEL_MINS,
  };
}

export function bar(value: number, max: number, width: number, full = "▰", empty = "▱"): string {
  const ratio = max <= 0 ? 0 : Math.min(1, Math.max(0, value / max));
  const n = Math.round(ratio * width);
  return full.repeat(n) + empty.repeat(width - n);
}

const HEADING = /^#{1,6}\s/;

/** The heading every log was written under before it could be changed; still read so old logs keep counting. */
export const DEFAULT_LOG_HEADING = "## Time Log";

/** "Time Log" -> "## Time Log"; "###   Log " -> "### Log". A heading must start with 1-6 #. */
export function asHeading(s: string, fallback: string): string {
  const t = s.trim().replace(/\s+/g, " ");
  if (!t) return fallback;
  return /^#{1,6} \S/.test(t) ? t : `## ${t.replace(/^#+\s*/, "")}`;
}

/** Every line that sits under any of the given headings (up to the next heading of any level). */
export function sectionLines(content: string, headings: string[]): string[] {
  const want = new Set(headings.map((x) => x.trim()));
  const out: string[] = [];
  let inside = false;
  for (const l of content.split("\n")) {
    if (HEADING.test(l)) {
      inside = want.has(l.trim());
      continue;
    }
    if (inside) out.push(l);
  }
  return out;
}

/**
 * Adds `line` to the section under `heading`: at the end, or right under the heading with `atTop` (newest first).
 * Creates the section at the end of the note if it is missing.
 */
export function insertUnderHeading(content: string, heading: string, line: string, atTop = false): string {
  const h = heading.trim();
  const lines = content.split("\n");
  const i = lines.findIndex((l) => l.trim() === h);
  if (i === -1) {
    const base = content.replace(/\s+$/, "");
    return (base ? base + "\n\n" : "") + h + "\n" + line + "\n";
  }
  if (atTop) {
    if (lines[i + 1] !== undefined && /^-\s*$/.test(lines[i + 1].trim())) lines.splice(i + 1, 1); // drop an empty "- " placeholder
    lines.splice(i + 1, 0, line);
    return lines.join("\n");
  }
  let end = lines.length;
  for (let j = i + 1; j < lines.length; j++) {
    if (HEADING.test(lines[j])) {
      end = j;
      break;
    }
  }
  let k = end - 1;
  while (k > i && lines[k].trim() === "") k--;
  if (k > i && /^-\s*$/.test(lines[k].trim())) {
    lines.splice(k, 1); // drop an empty "- " placeholder bullet
    k--;
    while (k > i && lines[k].trim() === "") k--;
  }
  lines.splice(k + 1, 0, line);
  const next = lines[k + 2];
  if (next !== undefined && HEADING.test(next)) lines.splice(k + 2, 0, "");
  return lines.join("\n");
}

/**
 * Marks the one "still running" time-log line. An Obsidian comment, so it is hidden when reading. The line has no
 * [mins:: N], so no total ever counts it; Stop turns it into the finished line in the same place.
 */
export const RUN_MARK = "%%wos-run%%";

/** Puts `line` where the running line already is, or adds it under `heading` if there is none. */
export function upsertRunningLine(content: string, heading: string, line: string, atTop = false): string {
  const lines = content.split("\n");
  const i = lines.findIndex((l) => l.includes(RUN_MARK));
  if (i === -1) return insertUnderHeading(content, heading, line, atTop);
  const cr = lines[i].endsWith("\r") ? "\r" : "";
  if (lines[i] === line + cr) return content;
  lines[i] = line + cr;
  return lines.join("\n");
}

/** Takes every running line out (a timer that was discarded, or moved to another note). */
export function removeRunningLines(content: string): string {
  if (!content.includes(RUN_MARK)) return content;
  return content
    .split("\n")
    .filter((l) => !l.includes(RUN_MARK))
    .join("\n");
}

/** Replaces the text between %% key:start %% and %% key:end %% (Obsidian comments, hidden when reading); appends the block if missing. */
export function replaceAutoBlock(content: string, key: string, body: string): string {
  const s = `%% ${key}:start %%`;
  const e = `%% ${key}:end %%`;
  const a = content.indexOf(s);
  const b = content.indexOf(e);
  const block = `${s}\n${body.trim()}\n${e}`;
  if (a !== -1 && b !== -1 && b > a) return content.slice(0, a) + block + content.slice(b + e.length);
  return content.replace(/\s+$/, "") + "\n\n" + block + "\n";
}

export function safeName(s: string): string {
  return s.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * A file or folder name with no spaces: words joined by "_", hyphens kept for dates and hyphenated words.
 * "Call the supplier" -> "Call_the_supplier"; "Sample - Team Offsite" -> "Sample_Team_Offsite"; "Q&A" -> "Q_and_A".
 */
export function fileSlug(s: string): string {
  return safeName(s)
    .replace(/\s+-\s+/g, "_")
    .replace(/\s*&\s*/g, "_and_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export interface WeekSummary {
  total: number;
  sessions: number;
  meetingMins: number;
  byProject: Record<string, number>;
  byTask: Record<string, TaskStat>;
  byKind: Record<string, number>;
  done: string[];
  perDay: { date: string; total: number }[];
}

export function mergeWeek(days: Days, ws: string): WeekSummary {
  const out: WeekSummary = {
    total: 0, sessions: 0, meetingMins: 0, byProject: {}, byTask: {}, byKind: {}, done: [], perDay: [],
  };
  for (let i = 0; i < 7; i++) {
    const date = addDays(ws, i);
    const d = days[date];
    out.perDay.push({ date, total: d?.total ?? 0 });
    if (!d) continue;
    out.total += d.total;
    out.sessions += d.sessions;
    out.meetingMins += d.meetingMins ?? 0;
    for (const [p, m] of Object.entries(d.byProject)) out.byProject[p] = (out.byProject[p] ?? 0) + m;
    for (const [k, m] of Object.entries(d.byKind ?? {})) out.byKind[k] = (out.byKind[k] ?? 0) + m;
    for (const [t, s] of Object.entries(d.byTask)) {
      const cur = out.byTask[t] ?? { mins: 0, project: s.project };
      cur.mins += s.mins;
      out.byTask[t] = cur;
    }
    for (const t of d.done ?? []) if (!out.done.includes(t)) out.done.push(t);
  }
  return out;
}

function sortedEntries<T>(rec: Record<string, T>, val: (v: T) => number): [string, T][] {
  return Object.entries(rec).sort((a, b) => val(b[1]) - val(a[1]));
}

function trend(now: number, before: number): string {
  if (now > before) return "▲";
  if (now < before) return "▼";
  return "=";
}

export function buildWeekBlock(days: Days, ws: string): string {
  const w = mergeWeek(days, ws);
  const out: string[] = [];
  out.push(`**Total logged:** ${fmtDur(w.total)} in ${w.sessions} sessions · meetings ${fmtDur(w.meetingMins)} · tasks finished ${w.done.length}`, "");
  out.push("| Day | Time |", "|---|---|");
  for (const d of w.perDay) out.push(`| ${DAY_NAMES[dow(d.date)]} ${d.date} | ${d.total ? fmtDur(d.total) : "–"} |`);
  out.push("", "| Project | Time |", "|---|---|");
  for (const [p, m] of sortedEntries(w.byProject, (v) => v)) out.push(`| ${plain(p) ? p : `[[${p}]]`} | ${fmtDur(m)} |`);
  out.push("", "| Worked on | Project | Time | Finished |", "|---|---|---|---|");
  for (const [t, s] of sortedEntries(w.byTask, (v) => v.mins)) {
    out.push(`| [[${t}]] | ${s.project} | ${fmtDur(s.mins)} | ${w.done.includes(t) ? "✅" : ""} |`);
  }
  return out.join("\n");
}

export function buildStatus(days: Days, today: string): string {
  const t = days[today] ?? emptyDay();
  const out: string[] = [`**Worked on (${fmtDur(t.total)}):**`];
  const tasks = sortedEntries(t.byTask, (v) => v.mins);
  if (tasks.length === 0) out.push("- nothing logged yet");
  for (const [name, s] of tasks) {
    const proj = s.project && !plain(s.project) && s.project !== name ? ` (${s.project})` : "";
    out.push(`- ${name}${proj} — ${fmtDur(s.mins)}${t.done.includes(name) ? " ✅ done" : ""}`);
  }
  return out.join("\n");
}

const p2 = (n: number): string => String(n).padStart(2, "0");

/** Local calendar date of a Date as YYYY-MM-DD. */
export function ymd(d: Date): string {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

/** Local clock time of a Date as HH:MM. */
export function hhmm(d: Date): string {
  return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

/** ISO week label such as 2026-W47 for a YYYY-MM-DD date. */
export function isoWeekLabel(date: string): string {
  const thu = toUTC(addDays(date, 4 - (dow(date) || 7)));
  const jan1 = Date.UTC(thu.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((thu.getTime() - jan1) / 86400000 + 1) / 7);
  return `${thu.getUTCFullYear()}-W${p2(week)}`;
}

export interface InboxItem {
  text: string;
  raw: string;
}

/** List lines under "## Items" (or in the whole note if that heading is missing). */
export function inboxItems(content: string): InboxItem[] {
  const lines = content.split("\n");
  const start = lines.findIndex((l) => l.trim() === "## Items");
  let end = lines.length;
  if (start !== -1) {
    for (let j = start + 1; j < lines.length; j++) {
      if (HEADING.test(lines[j])) {
        end = j;
        break;
      }
    }
  }
  const items: InboxItem[] = [];
  for (let i = start + 1; i < end; i++) {
    const m = /^\s*[-*]\s+(?:\[[ xX]\]\s+)?(\S.*)$/.exec(lines[i]);
    if (m) items.push({ text: m[1].trim(), raw: lines[i] });
  }
  return items;
}

/** Removes the first (or last) line that is exactly `line`. */
export function removeExactLine(content: string, line: string, fromEnd = false): string {
  const lines = content.split("\n");
  const i = fromEnd ? lines.lastIndexOf(line) : lines.indexOf(line);
  if (i === -1) return content;
  lines.splice(i, 1);
  return lines.join("\n");
}

/** "Call vendor (11-17 14:05)" -> "Call vendor" */
export function stripStamp(text: string): string {
  return text.replace(/\s*\(\d\d-\d\d \d\d:\d\d\)\s*$/, "").trim();
}

/** Reads the time-log lines of a daily note. The notes are the single source of truth, so any sync method works. */
export function parseDaily(content: string, projects: Set<string>, headings: string[] = [DEFAULT_LOG_HEADING]): DayStat {
  const day = emptyDay();
  for (const line of sectionLines(content, headings)) {
    const m = /^\s*- \d\d:\d\d-\d\d:\d\d \[mins:: (\d+)\]\s*(.*)$/.exec(line);
    if (!m) continue;
    const mins = parseInt(m[1], 10);
    let rest = m[2].trim();
    let kind: string = "work";
    for (const k of KINDS) {
      if (rest.startsWith(k.emoji)) {
        kind = k.id;
        rest = rest.slice(k.emoji.length).trim();
        break;
      }
    }
    const head = rest.split(" — ")[0];
    const links = Array.from(head.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)).map((x) => x[1]);
    const title = links[0] ?? (head.trim() || "General work");
    const pKey = links[1] ?? (kind === "meeting" ? MEETINGS : kind === "interrupt" ? INTERRUPTIONS : projects.has(title) ? title : NO_PROJECT);
    day.total += mins;
    day.sessions += 1;
    if (kind === "meeting") day.meetingMins += mins;
    day.byKind[kind] = (day.byKind[kind] ?? 0) + mins;
    day.byProject[pKey] = (day.byProject[pKey] ?? 0) + mins;
    const t = (day.byTask[title] ??= { mins: 0, project: pKey });
    t.mins += mins;
  }
  return day;
}

export const MEETING_MARK = "📅";

function gapOk(a: string, b: string, skipWeekends: boolean): boolean {
  for (let d = addDays(a, 1); d < b; d = addDays(d, 1)) if (!(skipWeekends && isWeekend(d))) return false;
  return true;
}

/** Longest run of logged days ever. */
export function bestStreak(days: Days, skipWeekends: boolean): number {
  const dates = Object.keys(days).filter((d) => days[d].total > 0).sort();
  let best = 0;
  let run = 0;
  let prev = "";
  for (const d of dates) {
    run = prev && gapOk(prev, d, skipWeekends) ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export interface Score {
  today: number;
  sessions: number;
  yesterday: number;
  goal: number;
  streak: number;
  best: number;
  week: number;
  lastWeek: number;
  weekDone: number;
  level: number;
  levelInto: number;
  levelNeed: number;
  inbox: number;
  last7: { label: string; mins: number; isToday: boolean }[];
  projects: [string, number][];
  kinds: [string, number][];
  doneToday: string[];
}

export function scoreData(days: Days, today: string, goalMins: number, skipWeekends: boolean, inbox: number): Score {
  const t = days[today] ?? emptyDay();
  const ws = weekStart(today);
  const week = mergeWeek(days, ws);
  const lv = level(totalAll(days));
  const st = streak(days, today, skipWeekends);
  return {
    today: t.total,
    sessions: t.sessions,
    yesterday: days[addDays(today, -1)]?.total ?? 0,
    goal: goalMins,
    streak: st,
    best: Math.max(st, bestStreak(days, skipWeekends)),
    week: week.total,
    lastWeek: sumRange(days, addDays(ws, -7), 7),
    weekDone: week.done.length,
    level: lv.level,
    levelInto: lv.into,
    levelNeed: lv.need,
    inbox,
    last7: Array.from({ length: 7 }, (_, i) => {
      const d = addDays(today, i - 6);
      return { label: DAY_NAMES[dow(d)], mins: days[d]?.total ?? 0, isToday: d === today };
    }),
    projects: sortedEntries(week.byProject, (v) => v),
    kinds: sortedEntries(week.byKind, (v) => v).map(([k, m]) => [`${kindOf(k).emoji} ${kindOf(k).label}`, m] as [string, number]),
    doneToday: t.done,
  };
}

export interface Back {
  path: string;
  title: string;
  activity: string;
  label: string;
  /** The intention of the task that was set aside, so going back does not ask again. */
  intent?: string;
}

export interface Timer {
  path: string;
  title: string;
  start: number;
  kind: "work" | "meeting";
  activity?: string;
  label?: string;
  back?: Back | null;
  /** Minutes promised for this session ("focus for 25 min"); 0 or missing = no limit. */
  target?: number;
  /** What this session is meant to achieve ("first draft of the intro"). Optional; checked when the timer stops. */
  intent?: string;
}

/** The task chosen once with Menu → G; start, jot and "log forgotten" use it until it is cleared. */
export interface Pin {
  path: string;
  title: string;
}

/** The running timer, a paused one and the pinned task live in a note so they follow you between devices. */
export function buildNow(t: Timer | null, paused: Timer | null = null, pin: Pin | null = null): string {
  const foot = "\n\n> Written by Work OS so the running timer follows you between laptop and phone. Do not edit by hand.\n";
  const pausedFm = [
    ...(paused ? [`timer_paused: ${JSON.stringify(JSON.stringify(paused))}`] : []),
    ...(pin ? [`timer_pin: ${JSON.stringify(JSON.stringify(pin))}`] : []),
  ];
  const pausedLine =
    (paused ? `\n\n⏸ Paused: [[${paused.title}]] since ${hhmm(new Date(paused.start))}. Menu → C continues it.` : "") +
    (pin ? `\n\n📌 Pinned: [[${pin.title}]]. Start, jot and "log time I forgot" go here until you clear it (Menu → G).` : "");
  if (!t) return ["---", "type: timer", ...pausedFm, "---"].join("\n") + `\n# Now\n\nNothing is being timed.${pausedLine}${foot}`;
  const k = kindOf(t.activity ?? (t.kind === "meeting" ? "meeting" : "work"));
  const fm = [
    "---", "type: timer",
    `timer_path: ${JSON.stringify(t.path)}`, `timer_title: ${JSON.stringify(t.title)}`,
    `timer_start: ${t.start}`, `timer_kind: ${t.kind}`,
    `timer_activity: ${k.id}`, `timer_label: ${JSON.stringify(t.label ?? "")}`,
  ];
  if (t.back) fm.push(`timer_back: ${JSON.stringify(JSON.stringify(t.back))}`);
  if (t.target) fm.push(`timer_target: ${t.target}`);
  if (t.intent) fm.push(`timer_intent: ${JSON.stringify(t.intent)}`);
  fm.push(...pausedFm);
  fm.push("---", "# Now", "", `▶ ${k.emoji} ${t.label ? `${t.label} · ` : ""}[[${t.title}]] since ${hhmm(new Date(t.start))} (${ymd(new Date(t.start))}).`);
  if (t.intent) fm.push("", `🎯 Intention: ${t.intent}`);
  if (t.back) fm.push("", `Paused for this: [[${t.back.title}]]. Stopping this timer offers to go back to it.`);
  return fm.join("\n") + pausedLine + foot;
}

/** The paused timer written by buildNow, if any. Its `start` is the moment it was paused. */
export function parsePaused(content: string): Timer | null {
  const fm = /^---\n([\s\S]*?)\n---/.exec(content);
  const m = fm ? /^timer_paused: (.*)$/m.exec(fm[1]) : null;
  if (!m) return null;
  try {
    const t = JSON.parse(String(JSON.parse(m[1].trim()))) as Partial<Timer>;
    if (typeof t.path !== "string" || typeof t.title !== "string" || typeof t.start !== "number") return null;
    return {
      path: t.path,
      title: t.title,
      start: t.start,
      kind: t.kind === "meeting" ? "meeting" : "work",
      activity: typeof t.activity === "string" ? t.activity : undefined,
      label: typeof t.label === "string" ? t.label : "",
      back: t.back ?? null,
      target: typeof t.target === "number" ? t.target : 0,
      intent: typeof t.intent === "string" ? t.intent : "",
    };
  } catch {
    return null;
  }
}

export function parseNow(content: string): Timer | null {
  const fm = /^---\n([\s\S]*?)\n---/.exec(content);
  if (!fm) return null;
  const get = (k: string): string | null => {
    const m = new RegExp(`^${k}: (.*)$`, "m").exec(fm[1]);
    return m ? m[1].trim() : null;
  };
  const start = Number(get("timer_start"));
  const rawPath = get("timer_path");
  if (!rawPath || !start) return null;
  try {
    const path = String(JSON.parse(rawPath));
    const rawTitle = get("timer_title");
    const title = rawTitle ? String(JSON.parse(rawTitle)) : path;
    const kind = get("timer_kind") === "meeting" ? "meeting" : "work";
    const activity = get("timer_activity") ?? (kind === "meeting" ? "meeting" : "work");
    const rawLabel = get("timer_label");
    const label = rawLabel ? String(JSON.parse(rawLabel)) : "";
    const rawBack = get("timer_back");
    const back = rawBack ? (JSON.parse(String(JSON.parse(rawBack))) as Back) : null;
    const target = Number(get("timer_target")) || 0;
    const rawIntent = get("timer_intent");
    const intent = rawIntent ? String(JSON.parse(rawIntent)) : "";
    return { path, title, start, kind, activity, label, back, target, intent };
  } catch {
    return null;
  }
}

export function parsePin(content: string): Pin | null {
  const fm = /^---\n([\s\S]*?)\n---/.exec(content);
  const m = fm ? /^timer_pin: (.*)$/m.exec(fm[1]) : null;
  if (!m) return null;
  try {
    const p = JSON.parse(String(JSON.parse(m[1].trim()))) as Partial<Pin>;
    return typeof p.path === "string" && typeof p.title === "string" ? { path: p.path, title: p.title } : null;
  } catch {
    return null;
  }
}

// ---------- priority and dates ----------

/** Task notes keep `priority: high|medium|low`; checkboxes use the Tasks-plugin marks ⏫ 🔼 🔽. */
export const PRIORITIES = [
  { id: "high", emoji: "🔴", label: "High", mark: "⏫" },
  { id: "medium", emoji: "🟡", label: "Medium", mark: "🔼" },
  { id: "low", emoji: "🟢", label: "Low", mark: "🔽" },
] as const;
export type PriorityId = (typeof PRIORITIES)[number]["id"];

export function parsePriority(v: unknown): PriorityId | null {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return PRIORITIES.find((p) => p.id === s)?.id ?? null;
}

export function priorityOfText(s: string): PriorityId | null {
  if (/⏫|🔺/.test(s)) return "high";
  if (/🔼/.test(s)) return "medium";
  if (/🔽/.test(s)) return "low";
  return null;
}

/** 0 high … 3 none, for sorting. */
export function priorityRank(p: PriorityId | null): number {
  const i = PRIORITIES.findIndex((x) => x.id === p);
  return i === -1 ? PRIORITIES.length : i;
}

/** "Book venue ⏫ 📅 2026-12-01" -> "Book venue" */
export function stripTaskMarks(s: string): string {
  return s.replace(/📅\s*\d{4}-\d\d-\d\d/g, "").replace(/⏫|🔺|🔼|🔽/g, "").replace(/\s+/g, " ").trim();
}

export type DateFilter = { mode: "all" } | { mode: "soon" } | { mode: "week" } | { mode: "on"; date: string };

/** soon = overdue or due today; week = due by Sunday of this week (overdue included); on = due exactly that day. */
export function matchesDate(due: string | null, f: DateFilter, today: string): boolean {
  switch (f.mode) {
    case "all":
      return true;
    case "soon":
      return due !== null && due <= today;
    case "week":
      return due !== null && due <= addDays(weekStart(today), 6);
    case "on":
      return due === f.date;
  }
}

/** Accepts 2026-12-01, "today", "tomorrow", "+3" (days from today). */
export function parseDateInput(s: string, today: string): string | null {
  const v = s.trim().toLowerCase();
  if (/^\d{4}-\d\d-\d\d$/.test(v)) return v;
  if (v === "today") return today;
  if (v === "tomorrow") return addDays(today, 1);
  const m = /^\+(\d{1,3})$/.exec(v);
  return m ? addDays(today, parseInt(m[1], 10)) : null;
}

/** The next given weekday (1 = Monday … 5 = Friday); today counts if it is that day. */
export function nextWeekday(today: string, day: number): string {
  return addDays(today, (day - dow(today) + 7) % 7);
}

/** How a focus session ended, chosen with one tap at Stop. Written at the end of the log line. */
export const OUTCOMES = [
  { mark: "✅", label: "✅ I did what I said" },
  { mark: "🟡", label: "🟡 Partly" },
  { mark: "😵", label: "😵 I got distracted" },
] as const;

/** Counts a daily note's time-log lines that end with each outcome mark. */
export function countOutcomes(dailyContent: string, headings: string[] = [DEFAULT_LOG_HEADING]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const line of sectionLines(dailyContent, headings)) {
    if (!/\[mins:: \d+\]/.test(line)) continue;
    for (const o of OUTCOMES) if (line.trimEnd().endsWith(o.mark)) out[o.mark] = (out[o.mark] ?? 0) + 1;
  }
  return out;
}

/** Total of the [mins:: N] lines under the time-log heading(s) in one note. */
export function sumTimeLog(content: string, headings: string[] = [DEFAULT_LOG_HEADING]): number {
  let total = 0;
  for (const line of sectionLines(content, headings)) {
    const m = /^\s*- .*\[mins:: (\d+)\]/.exec(line);
    if (m) total += parseInt(m[1], 10);
  }
  return total;
}

export interface CheckItem {
  line: number;
  text: string;
  done: boolean;
  heading: string;
  indent: number;
}

/** Every checkbox line in a note, with the heading it sits under. Skips fenced code blocks and empty boxes. */
export function parseCheckboxes(content: string): CheckItem[] {
  const out: CheckItem[] = [];
  let heading = "";
  let inCode = false;
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const h = /^#{1,6}\s+(.*)$/.exec(l);
    if (h) {
      heading = h[1].trim();
      continue;
    }
    const m = /^(\s*)(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(\S.*)$/.exec(l);
    if (m) out.push({ line: i, text: m[3].trim(), done: m[2] !== " ", heading, indent: m[1].length });
  }
  return out;
}

/** Ticks or unticks the checkbox on one line, only if that line still holds the same text. */
export function setCheckbox(content: string, line: number, text: string, done: boolean): string | null {
  const lines = content.split("\n");
  const l = lines[line];
  if (l === undefined) return null;
  const m = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+)(\S.*)$/.exec(l);
  if (!m || m[4].trim() !== text) return null;
  lines[line] = `${m[1]}${done ? "x" : " "}${m[3]}${m[4]}`;
  return lines.join("\n");
}

/** "Call [[Sam|him]] about [[Plan]]" -> "Call him about Plan" */
export function plainText(s: string): string {
  return s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").replace(/\[\[([^\]]+)\]\]/g, "$1").replace(/\*\*|__/g, "");
}

export function dueOf(s: string): string | null {
  const m = /📅\s*(\d{4}-\d\d-\d\d)/.exec(s);
  return m ? m[1] : null;
}

/**
 * "3:00 ate lunch" -> 15:00 (when it is already afternoon) + "ate lunch"; "3pm …", "15:00 …", "9.30 …" work too.
 * No time at the start -> time null and the whole text back.
 */
export function leadingTime(text: string, now: Date): { time: string | null; rest: string } {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*[-–·:]?\s+(.+)$/i.exec(text.trim());
  if (!m || (m[2] === undefined && !m[3])) return { time: null, rest: text.trim() }; // a bare number ("2 calls") is not a time
  let h = Number(m[1]);
  const min = Number(m[2] ?? "0");
  const ampm = m[3]?.toLowerCase();
  if (h > 23 || min > 59 || (ampm && (h < 1 || h > 12))) return { time: null, rest: text.trim() };
  if (ampm === "pm" && h < 12) h += 12;
  else if (ampm === "am" && h === 12) h = 0;
  else if (!ampm && h >= 1 && h <= 11 && h + 12 <= now.getHours()) h += 12; // "3:00" said at 16:00 means 15:00
  return { time: `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`, rest: m[4].trim() };
}

