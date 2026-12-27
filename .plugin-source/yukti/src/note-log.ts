import { asHeading, eolOf, findHeading, insertUnderHeading, outsideCode, replaceLine } from "../../shared/sections";
import { RUNNING, SHORT, short, strong, timeFirst } from "../../shared/day-line";
import { formatEst, minutesOf, TIME_BLOCK } from "./parse";

/** The lines Yukti writes in your own notes. Pure: text in, text out. */

/** One stretch of work, as a line needs it. */
export interface Entry {
  /** "YYYY-MM-DD HH:mm" */
  start: string;
  /** null while the timer runs. */
  end: string | null;
  minutes: number;
  /** What was done: a step, or your own words. "" when nothing was said. */
  what: string;
  title: string;
  /** A ready link to the note, or "" when there's none to show. */
  link: string;
  /** "note" = the task has its own note, so the link names it. */
  kind: "note" | "inline" | "ritual";
  /** Also carry the length as "[mins:: 45]". */
  mins?: boolean;
}

/** The length as a field other plugins add up. Never on a running line: that time isn't known yet. */
const minsOf = (e: Entry): string => (e.mins === true && e.end !== null ? `[mins:: ${e.minutes}]` : "");
/** One already on the line, whatever the setting says now. */
const MINS = /^ ?\[mins:: \d+\]/;

/** A note's name is a bold link; a checkbox's own words are bold when they're short. */
const bold = (name: string): string => (name.startsWith("[") ? `**${name}**` : strong(name));
const named = (e: Entry): string => (e.kind !== "inline" && e.link ? `**${e.link}**` : strong(e.title));
/** What it was: "**[[Goals]]**: Step 1". Used to write a line and to find it again. */
const core = (e: Entry): string => `${named(e)}${e.what ? `: ${e.what}` : ""}`;

const dailySpan = (e: Entry): string => `${e.start.slice(11)}${e.end ? `-${e.end.slice(11)}` : ""}`;
const lead = (e: Entry): string => timeFirst({ time: dailySpan(e), minutes: e.end === null ? null : e.minutes, running: e.end === null, field: e.mins === true });

/** "- 11:20-12:05 · 45m · **[[Goals]]**: Step 1" */
export const dailyLine = (e: Entry): string => `- ${lead(e)}${core(e)}${e.kind === "inline" && e.link ? ` (${e.link})` : ""}`;

const LINK = String.raw`(?:\[\[.*?\]\]|\[.*?\]\(.*?\))`;
/** Before 2.4: "- 11:20-12:05 [[Goals]] › **Step 1** _45 min_ (routine)". */
const OLD = /^- (?:\d{2}:\d{2})(?:-\d{2}:\d{2})? (?:\[mins:: \d+\] )?(?:▶ )?(.*?) _(?:running|\d+ min|\d+h \d{2}m)_(?: \((?:ritual|routine)\))?(.*)$/;
const NEW = new RegExp(String.raw`^- (?:\d{2}:\d{2})(?:-\d{2}:\d{2})?(?: \[mins:: \d+\]| · (?:${RUNNING}|${SHORT}) ·) (.*)$`);

/** What a daily line says after its times, in today's form. */
function wordsOf(line: string, e: Entry): string {
  const now = NEW.exec(line)?.[1];
  const old = now === undefined || line.includes("] ") ? OLD.exec(line) : null;
  if (!old) return now ?? line;
  const plain = `**${e.title}${e.what ? ` › ${e.what}` : ""}**`;
  const said = old[1] ?? "";
  const body = said === plain ? core({ ...e, link: "" }) : said.replace(new RegExp(`^(${LINK}) › \\*\\*(.*)\\*\\*$`), "**$1**: $2");
  return `${body}${old[2] ?? ""}`;
}

/** "edited" = the line is there but its words are yours now, so it's left alone. */
export type LineResult = { text: string; result: "changed" | "edited" | "missing" };

/**
 * Changes one daily line from `from` to `to`, or removes it when `to` is null. Only the times, the length and the
 * name change; anything you added to the line stays.
 */
export function changeDaily(text: string, from: Entry, to: Entry | null): LineResult {
  const eol = eolOf(text);
  const lines = text.split(/\r?\n/);
  const same = lines.flatMap((l, i) => (l.startsWith(`- ${dailySpan(from)} `) && (from.end !== null || l.includes("▶")) ? [{ i, words: wordsOf(l, from) }] : []));
  // The link may have been rewritten after a rename, or not have been there yet.
  const linked = new RegExp(`^\\*\\*(${LINK})\\*\\*`);
  const bodyIn = (words: string): { body: string; link: string } | null => {
    const link = from.kind === "inline" ? "" : (linked.exec(words)?.[1] ?? "");
    const body = core({ ...from, link: from.kind === "inline" ? from.link : link });
    return words.startsWith(body) ? { body, link } : null;
  };
  const hit = same.map((x) => ({ ...x, found: bodyIn(x.words) })).find((x) => x.found !== null);
  if (!hit?.found) return { text, result: same.length > 0 ? "edited" : "missing" };
  if (to === null) lines.splice(hit.i, 1);
  else {
    const link = to.kind !== "inline" && hit.found.link !== "" && to.title === from.title ? hit.found.link : to.link;
    lines[hit.i] = `- ${lead(to)}${core({ ...to, link })}${hit.words.slice(hit.found.body.length)}`;
  }
  return { text: lines.join(eol), result: "changed" };
}

/** "- 15:10 · ✓ finished · **[[Pay rent]]**" */
export const finishedLine = (clock: string, name: string): string => `- ${clock} · ✓ finished · ${bold(name)}`;

/** Takes a "finished" line out again, when the task is reopened the same day. */
export function removeFinished(text: string, name: string): string {
  const line = text.split(/\r?\n/).find((l) => (/^- \d{2}:\d{2} · ✓ /.test(l) && l.trimEnd().endsWith(`✓ finished · ${bold(name)}`)) || (/^- \d{2}:\d{2} ✓ /.test(l) && l.trimEnd().endsWith(`✓ ${name} finished`)));
  return line === undefined ? text : (replaceLine(text, line, null) ?? text);
}

/** "- 06:30 · ✓ 10m · **[[Exercise]]**": done, but not timed. `who` is the link to its note, or its name. */
export const tickedLine = (clock: string, who: string, minutes: number): string => `- ${clock ? `${clock} · ` : ""}✓ ${short(minutes)} · ${bold(who)}`;

/** Your words under the day's own heading, newest day first. More words on the same day go below the earlier ones. */
export function withDayNote(text: string, heading: string, day: string, words: string): string {
  const eol = eolOf(text);
  const lines = text.split(/\r?\n/);
  const said = words.trim().split(/\r?\n/);
  let h = findHeading(lines, heading);
  if (h < 0) {
    while (lines.length > 0 && (lines[lines.length - 1] ?? "").trim() === "") lines.pop();
    lines.push("", heading);
    h = lines.length - 1;
  }
  const open = outsideCode(lines);
  const next = (from: number, level: RegExp): number => {
    const i = lines.findIndex((l, n) => n > from && open[n] === true && level.test(l));
    return i < 0 ? lines.length : i;
  };
  const end = next(h, /^#{1,2}\s/);
  const at = lines.findIndex((l, i) => i > h && i < end && open[i] === true && l.trim() === `### ${day}`);
  if (at < 0) {
    // One blank line on each side, whatever was there.
    let after = h + 1;
    while (after < lines.length && (lines[after] ?? "").trim() === "") after++;
    lines.splice(h + 1, after - h - 1, "", `### ${day}`, "", ...said, "");
  } else {
    let to = next(at, /^#{1,3}\s/);
    const stop = to;
    while (to > at + 1 && (lines[to - 1] ?? "").trim() === "") to--;
    lines.splice(to, stop - to, "", ...said, "");
  }
  return lines.join(eol);
}

/** The time is left out for a day you add later and don't remember it. */
const TICK = new RegExp(`^- (?:(\\d{2}:\\d{2}) · )?✓ ${SHORT} · (.*)$`);
/** Before 2.4: "- 06:30 ✓ [[Exercise]] _10 min_ (routine)", or "(ritual)" before 1.22. */
const OLD_TICK = /^- (?:(\d{2}:\d{2}) )?✓ (.*) _[^_]+_ \((?:ritual|routine)\)(.*)$/;

/** One line per routine a day: the old one goes, the new one comes. `minutes` 0 only removes it. */
export function tickRitual(text: string, heading: string, clock: string, name: string, minutes: number, own = name): string {
  const read = (l: string): { l: string; clock: string; rest: string } | null => {
    const now = TICK.exec(l);
    const who = now ? [name, own].map(bold).find((n) => now[2]?.startsWith(n)) : undefined;
    if (now && who !== undefined) return { l, clock: now[1] ?? "", rest: (now[2] ?? "").slice(who.length) };
    const old = OLD_TICK.exec(l);
    return old && [name, own].includes(old[2] ?? "") ? { l, clock: old[1] ?? "", rest: old[3] ?? "" } : null;
  };
  const mine = text.split(/\r?\n/).map(read).find((x) => x !== null);
  if (mine && minutes > 0) return replaceLine(text, mine.l, tickedLine(mine.clock, own, minutes) + mine.rest) ?? text;
  const base = mine ? (replaceLine(text, mine.l, null) ?? text) : text;
  return minutes > 0 ? insertUnderHeading(base, heading, tickedLine(clock, own, minutes)) : base;
}

// ---------- inside the task's own note ----------

const NOTE_TICK = new RegExp(String.raw`^- (\d{4}-\d{2}-\d{2}) (?:(\d{2}:\d{2}) )?✓ (${SHORT})(?: ·)?\s*(.*)$`);
const NOTE_TIME = new RegExp(String.raw`^- (\d{4}-\d{2}-\d{2} \d{2}:\d{2}) → ((?:\d{4}-\d{2}-\d{2} )?\d{2}:\d{2}) · (${SHORT})(?: \[mins:: \d+\])?(?: ·)?\s*(.*)$`);

/**
 * In a routine's own note: "- 2026-12-26 06:30 ✓ 10m", one a day, for a day it was ticked and not timed. 0 takes it out.
 * `words` replaces what's written after the length; without it, that stays.
 */
export function tickInNote(text: string, heading: string, day: string, clock: string, minutes: number, words?: string): string {
  const old = text.split(/\r?\n/).find((l) => l.startsWith(`- ${day} `) && NOTE_TICK.test(l));
  const line = (at: string, rest: string): string => `- ${day} ${at ? `${at} ` : ""}✓ ${formatEst(minutes)}${rest}`;
  const own = words === undefined ? null : words ? ` · ${words}` : "";
  if (old !== undefined) {
    const kept = old.replace(new RegExp(String.raw`^- \S+ (?:\d{2}:\d{2} )?✓ ${SHORT}`), "");
    return replaceLine(text, old, minutes > 0 ? line(NOTE_TICK.exec(old)?.[2] ?? "", own ?? kept) : null) ?? text;
  }
  if (minutes <= 0) return text;
  // Without a time it's put where the start of that day belongs.
  const placed = line(clock || "00:00", own ?? "");
  const out = insertUnderHeading(text, heading, placed, "auto-newest");
  return clock ? out : (replaceLine(out, placed, line("", own ?? "")) ?? out);
}

/** What you set out to do, and what came of it: "Park, 2 rounds. Done: 3 km". */
export const joinSaid = (what: string, got: string): string => [what, got ? `Done: ${got}` : ""].filter((s) => s !== "").join(". ");
export function splitSaid(words: string): { what: string; got: string } {
  const m = /^(?:(.*?)\. )?Done: (.*)$/.exec(words.trim());
  return m ? { what: m[1] ?? "", got: m[2] ?? "" } : { what: words.trim(), got: "" };
}

export interface RoutineLines {
  /** Start and end as "YYYY-MM-DD HH:mm". One still running isn't here. */
  timed: { start: string; end: string; minutes: number; words: string }[];
  /** By day. */
  ticks: Map<string, { clock: string; minutes: number; words: string }>;
}

/** Each time it was done. The length written on the line counts, also when you changed it by hand. */
export function routineLines(text: string): RoutineLines {
  const out: RoutineLines = { timed: [], ticks: new Map() };
  const lines = text.split(/\r?\n/);
  const open = outsideCode(lines);
  lines.forEach((l, i) => {
    if (open[i] !== true) return;
    const t = NOTE_TIME.exec(l);
    if (t) {
      const start = t[1] ?? "";
      const end = t[2] ?? "";
      out.timed.push({ start, end: end.length > 5 ? end : `${start.slice(0, 10)} ${end}`, minutes: minutesOf(t[3] ?? ""), words: (t[4] ?? "").trim() });
    }
    const k = NOTE_TICK.exec(l);
    if (k) out.ticks.set(k[1] ?? "", { clock: k[2] ?? "", minutes: minutesOf(k[3] ?? ""), words: (k[4] ?? "").trim() });
  });
  return out;
}

const NOTE_AT = /^- (\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))? (?:→|✓) /;

/** A routine's times, newest first. Lines of yours between them stay where they are, and only times next to each other change places. */
export function sortTimes(text: string): string {
  const lines = text.split(/\r?\n/);
  const open = outsideCode(lines);
  const key = (i: number): string | null => {
    const m = open[i] === true ? NOTE_AT.exec(lines[i] ?? "") : null;
    return m ? `${m[1] ?? ""} ${m[2] ?? ""}` : null;
  };
  for (let i = 0; i < lines.length; i++) {
    let end = i;
    while (key(end) !== null) end++;
    if (end - i < 2) continue;
    const run = lines.slice(i, end).map((l, n) => ({ l, k: key(i + n) ?? "" })).sort((a, z) => z.k.localeCompare(a.k));
    lines.splice(i, end - i, ...run.map((r) => r.l));
    i = end;
  }
  return lines.join(eolOf(text));
}

/** Takes the finished line that began at `start` out of a routine's note. */
export function dropTimed(text: string, start: string): string {
  const line = text.split(/\r?\n/).find((l) => NOTE_TIME.exec(l)?.[1] === start);
  return line === undefined ? text : (replaceLine(text, line, null) ?? text);
}

/** The title and the reason at the top of a routine's note, after either was changed. */
export function retitle(text: string, from: { name: string; why: string }, to: { name: string; why: string }): string {
  const lines = text.split(/\r?\n/);
  const open = outsideCode(lines);
  const at = (test: (l: string) => boolean): number => lines.findIndex((l, i) => open[i] === true && test(l));
  const title = at((l) => l.trim() === `# ${from.name}`);
  if (title >= 0) lines[title] = `# ${to.name}`;
  const why = at((l) => /^\*\*Why:\*\* /.test(l));
  if (from.why !== to.why && to.why) {
    if (why >= 0) lines[why] = `**Why:** ${to.why}`;
    else if (title >= 0) lines.splice(title + 1, 0, "", `**Why:** ${to.why}`);
  }
  return lines.join(eolOf(text));
}

const SUMMARY = "## Summary";
const SUMMARY_LINE = /^- \*\*(?:Consistency|Days|Times due|Time spent|Last done|\d{4}(?:-\d{2})?):\*\* /;

/** The numbers at the top of a routine's note, rewritten in place. Anything of yours under the same heading stays. */
export function withRoutineSummary(text: string, summary: readonly string[]): string {
  if (summary.length === 0) return text;
  const eol = eolOf(text);
  const lines = text.split(/\r?\n/);
  const open = outsideCode(lines);
  const h = lines.findIndex((l, i) => open[i] === true && l.trim() === SUMMARY);
  if (h < 0) {
    const first = lines.findIndex((l, i) => open[i] === true && /^## /.test(l));
    if (first < 0) return `${text.trimEnd()}${eol}${eol}${[SUMMARY, ...summary].join(eol)}${eol}`;
    lines.splice(first, 0, SUMMARY, ...summary, "");
    return lines.join(eol);
  }
  const next = lines.findIndex((l, i) => i > h && open[i] === true && /^#{1,6}\s/.test(l));
  const end = next < 0 ? lines.length : next;
  const section = lines.slice(h + 1, end);
  const at = section.findIndex((l) => SUMMARY_LINE.test(l));
  const kept = section.filter((l) => !SUMMARY_LINE.test(l));
  kept.splice(at < 0 ? 0 : at, 0, ...summary);
  lines.splice(h + 1, end - h - 1, ...kept);
  return lines.join(eol);
}

const span = (e: Entry): string =>
  e.end === null ? "now" : `${e.end.slice(0, 10) === e.start.slice(0, 10) ? e.end.slice(11) : e.end} · ${formatEst(e.minutes)}`;

const field = (e: Entry): string => (minsOf(e) ? ` ${minsOf(e)}` : "");

/** "- 2026-12-26 11:20 → 12:05 · 45m · Step 1: free hours. Done: counted 6 days" */
export function taskLine(e: Entry, got = ""): string {
  const said = joinSaid(e.what, got);
  return `- ${e.start} → ${span(e)}${field(e)}${said ? ` · ${said}` : ""}`;
}

export function changeTask(text: string, from: Entry, to: Entry | null, got = ""): LineResult {
  const eol = eolOf(text);
  const lines = text.split(/\r?\n/);
  const head = `- ${from.start} → ${span(from)}`;
  const after = (l: string): string => l.slice(head.length).replace(MINS, "").trimEnd();
  const same = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.startsWith(head) && /^( ·|$)/.test(after(l)));
  const said = (l: string): boolean => from.what === "" || after(l).startsWith(` · ${from.what}`);
  // A routine's note is its only record, so its line is always finished, whatever you made of the words.
  const hit = same.find(({ l }) => said(l)) ?? (from.kind === "ritual" ? same[0] : undefined);
  if (!hit) return { text, result: same.length > 0 ? "edited" : "missing" };
  if (to === null) lines.splice(hit.i, 1);
  else {
    let rest = after(hit.l);
    if (from.what !== to.what && said(hit.l)) {
      const kept = from.what === "" ? rest.replace(/^ · /, "") : rest.slice(3 + from.what.length).replace(/^\. /, "");
      const words = [to.what, kept].filter((s) => s !== "").join(". ");
      rest = words ? ` · ${words}` : "";
    }
    if (got) rest = rest ? `${rest}. Done: ${got}` : ` · Done: ${got}`;
    lines[hit.i] = `- ${to.start} → ${span(to)}${field(to)}${rest}`;
  }
  return { text: lines.join(eol), result: "changed" };
}

export const SUMMARY_PLACES = ["top", "list", "off"] as const;
export type SummaryPlace = (typeof SUMMARY_PLACES)[number];

const PURPOSE = /^\*\*Purpose:\*\* /;
const TIME = /^\*\*Time:\*\* /;

/** After the title, or after the properties when there's no title. */
function belowTitle(lines: readonly string[]): number {
  const text = outsideCode(lines);
  const title = lines.findIndex((l, i) => text[i] === true && /^# \S/.test(l));
  if (title >= 0) return title + 1;
  if (lines[0]?.trim() !== "---") return 0;
  const close = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  return close > 0 ? close + 1 : 0;
}

/** Purpose and total, kept as one pair of lines that is rewritten in place. */
export function withSummary(text: string, purpose: string, time: string, place: SummaryPlace, heading: string): string {
  if (place === "off") return text;
  const eol = eolOf(text);
  const lines = text.split(/\r?\n/);
  const open = outsideCode(lines);
  const at = lines.findIndex((l, i) => open[i] === true && TIME.test(l));
  const pair = [...(purpose ? [`**Purpose:** ${purpose}`] : []), `**Time:** ${time}`];
  if (at >= 0) {
    const first = PURPOSE.test(lines[at - 1] ?? "") ? at - 1 : at;
    lines.splice(first, at - first + 1, ...(purpose ? pair : first < at ? [lines[first] ?? "", ...pair] : pair));
    return lines.join(eol);
  }
  let to = belowTitle(lines);
  if (place === "list") {
    const h = findHeading(lines, heading);
    if (h < 0) return text;
    to = h + 1;
  }
  const blankBefore = to > 0 && place === "top" ? [""] : [];
  // One blank line after, never two.
  const blankAfter = (lines[to] ?? "").trim() === "" && to < lines.length ? [] : [""];
  lines.splice(to, 0, ...blankBefore, ...pair, ...blankAfter);
  return lines.join(eol);
}

/** Makes the log's heading near the top, for those who want the list there. Without this it's added at the end. */
export function withHeadingOnTop(text: string, heading: string): string {
  const lines = text.split(/\r?\n/);
  if (findHeading(lines, heading) >= 0) return text;
  const to = belowTitle(lines);
  lines.splice(to, 0, "", asHeading(heading, "## Time log"));
  return lines.join(eolOf(text));
}

const BLOCK = new RegExp(`^\`\`\`(?:${TIME_BLOCK}|task-hub-time)[ \\t]*\\r?\\n(?:[^\`]*\\r?\\n)?\`\`\`[ \\t]*(\\r?\\n|$)`, "m");

/** The old code block becomes ordinary lines, newest first, so nothing it showed is lost. */
export function withoutTimeBlock(text: string, sessions: readonly Entry[]): string {
  const eol = eolOf(text);
  const lines = [...sessions].sort((a, b) => b.start.localeCompare(a.start)).map((e) => taskLine(e) + eol).join("");
  return text.replace(BLOCK, () => lines);
}
