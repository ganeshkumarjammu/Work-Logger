import { asHeading, eolOf, findHeading, insertUnderHeading, outsideCode, replaceLine } from "../../shared/sections";
import { duration } from "../../shared/clock";
import { formatEst, TIME_BLOCK } from "./parse";

/** The lines Task Hub writes in your own notes. Pure: text in, text out. */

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

const RUNNING = "running";
const DURATION = String.raw`(?:running|\d+ min|\d+h \d{2}m)`;

/** The part of a daily line that says what it was. Used to write a line and to find it again. */
function dailyBody(e: Entry): string {
  if (e.kind !== "inline" && e.link) return e.what ? `${e.link} › **${e.what}**` : `**${e.link}**`;
  return plainBody(e);
}

/** Without a link. Routines were written like this before 1.26. */
const plainBody = (e: Entry): string => `**${e.title}${e.what ? ` › ${e.what}` : ""}**`;

const dailySpan = (e: Entry): string => `${e.start.slice(11)}${e.end ? `-${e.end.slice(11)}` : ""}`;
const dailyTime = (e: Entry): string => (e.end === null ? RUNNING : duration(e.minutes));

/** Between the time and the words. */
const lead = (e: Entry): string => (e.end === null ? "▶ " : minsOf(e) ? `${minsOf(e)} ` : "");

/** "- 11:20-12:05 [[Goals]] › **Step 1** _45 min_" */
export function dailyLine(e: Entry): string {
  const tail = e.kind === "ritual" ? " (routine)" : e.kind === "inline" && e.link ? ` (${e.link})` : "";
  return `- ${dailySpan(e)} ${lead(e)}${dailyBody(e)} _${dailyTime(e)}_${tail}`;
}

/** What identifies a line even when its link was rewritten after a rename. */
const mark = (e: Entry): string => (e.kind !== "inline" && e.link ? (e.what ? `› **${e.what}**` : e.kind === "ritual" ? "(routine)" : "") : dailyBody(e));

/** "edited" = the line is there but its words are yours now, so it's left alone. */
export type LineResult = { text: string; result: "changed" | "edited" | "missing" };

/**
 * Changes one daily line from `from` to `to`, or removes it when `to` is null. Only the times, the length and the
 * name change; anything you added to the line stays.
 */
export function changeDaily(text: string, from: Entry, to: Entry | null): LineResult {
  const eol = eolOf(text);
  const lines = text.split(/\r?\n/);
  const head = `- ${dailySpan(from)} ${from.end === null ? "▶ " : ""}`;
  const same = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.startsWith(head));
  const older = from.kind === "ritual" && from.link !== "" ? plainBody(from) : null;
  const hit = same.find(({ l }) => l.includes(mark(from)) || (older !== null && l.includes(older)));
  if (!hit) return { text, result: same.length > 0 ? "edited" : "missing" };
  if (to === null) lines.splice(hit.i, 1);
  else {
    let rest = hit.l.slice(head.length).replace(MINS, "").trimStart();
    if (older !== null && rest.includes(older)) rest = rest.replace(older, () => dailyBody(to));
    else if (from.what !== to.what || from.title !== to.title) {
      const link = /^\*?\*?(\[\[.*?\]\]|\[.*?\]\(.*?\))/.exec(rest)?.[1];
      const old = dailyBody({ ...from, link: from.kind === "inline" ? from.link : (link ?? from.link) });
      const now = dailyBody({ ...to, link: to.kind === "inline" ? to.link : (link ?? to.link) });
      rest = rest.replace(old, () => now);
    }
    rest = rest.replace(new RegExp(` _${DURATION}_`), () => ` _${dailyTime(to)}_`);
    lines[hit.i] = `- ${dailySpan(to)} ${lead(to)}${rest}`;
  }
  return { text: lines.join(eol), result: "changed" };
}

/** "- 15:10 ✓ [[Pay rent]] finished" */
export const finishedLine = (clock: string, name: string): string => `- ${clock} ✓ ${name} finished`;

/** Takes a "finished" line out again, when the task is reopened the same day. */
export function removeFinished(text: string, name: string): string {
  const line = text.split(/\r?\n/).find((l) => /^- \d{2}:\d{2} ✓ /.test(l) && l.trimEnd().endsWith(`✓ ${name} finished`));
  return line === undefined ? text : (replaceLine(text, line, null) ?? text);
}

/** "- 06:30 ✓ [[Exercise]] _10 min_ (routine)": done, but not timed. `who` is the link to its note, or its name. */
export const tickedLine = (clock: string, who: string, minutes: number): string => `- ${clock} ✓ ${who} _${duration(minutes)}_ (routine)`;

/** A routine's line may end with a link to what you wrote about it. */
/** "ritual" is what versions before 1.22 wrote. */
const RITUAL_END = /\((?:ritual|routine)\)( · .*)?\s*$/;

/** Adds that link to the routine's last line of the day, once. No line yet: nothing changes. */
export function linkRitualLine(text: string, name: string, link: string, own = name): string {
  const mine = text.split(/\r?\n/).filter((l) => /^- \d{2}:\d{2}/.test(l) && RITUAL_END.test(l) && [`✓ ${name} _`, `**${name}**`, `**${name} › `, `✓ ${own} _`, `**${own}**`, `${own} › `].some((x) => l.includes(x)));
  const last = mine[mine.length - 1];
  if (last === undefined || mine.some((l) => RITUAL_END.exec(l)?.[1] !== undefined)) return text;
  return replaceLine(text, last, `${last.trimEnd()} · ${link}`) ?? text;
}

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

/** One line per routine a day: the old one goes, the new one comes. `minutes` 0 only removes it. */
export function tickRitual(text: string, heading: string, clock: string, name: string, minutes: number, own = name): string {
  const old = text.split(/\r?\n/).find((l) => /^- \d{2}:\d{2} ✓ /.test(l) && (l.includes(`✓ ${name} _`) || l.includes(`✓ ${own} _`)) && RITUAL_END.test(l));
  if (old !== undefined && minutes > 0) return replaceLine(text, old, tickedLine(old.slice(2, 7), own, minutes) + (RITUAL_END.exec(old)?.[1] ?? "")) ?? text;
  const base = old === undefined ? text : (replaceLine(text, old, null) ?? text);
  return minutes > 0 ? insertUnderHeading(base, heading, tickedLine(clock, own, minutes)) : base;
}

// ---------- inside the task's own note ----------

/** In a routine's own note: "- 2026-12-26 06:30 ✓ 10m", one a day, for a day it was ticked and not timed. 0 takes it out. */
export function tickInNote(text: string, heading: string, day: string, clock: string, minutes: number): string {
  const old = text.split(/\r?\n/).find((l) => l.startsWith(`- ${day} `) && /^- \S+ \d{2}:\d{2} ✓ /.test(l));
  if (old !== undefined) {
    // Words you added after the time stay.
    const rest = old.replace(/^- \S+ \d{2}:\d{2} ✓ (?:\d+h(?: \d+m)?|\d+m)/, "");
    return replaceLine(text, old, minutes > 0 ? `- ${day} ${old.slice(13, 18)} ✓ ${formatEst(minutes)}${rest}` : null) ?? text;
  }
  return minutes > 0 ? insertUnderHeading(text, heading, `- ${day} ${clock} ✓ ${formatEst(minutes)}`, "auto-newest") : text;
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
  const said = [e.what, got ? `Done: ${got}` : ""].filter((s) => s !== "").join(". ");
  return `- ${e.start} → ${span(e)}${field(e)}${said ? ` · ${said}` : ""}`;
}

export function changeTask(text: string, from: Entry, to: Entry | null, got = ""): LineResult {
  const eol = eolOf(text);
  const lines = text.split(/\r?\n/);
  const head = `- ${from.start} → ${span(from)}`;
  const after = (l: string): string => l.slice(head.length).replace(MINS, "").trimEnd();
  const same = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.startsWith(head) && /^( ·|$)/.test(after(l)));
  const hit = same.find(({ l }) => (from.what === "" ? true : after(l).startsWith(` · ${from.what}`)));
  if (!hit) return { text, result: same.length > 0 ? "edited" : "missing" };
  if (to === null) lines.splice(hit.i, 1);
  else {
    let rest = after(hit.l);
    if (from.what !== to.what) {
      const kept = from.what === "" ? rest.replace(/^ · /, "") : rest.slice(3 + from.what.length).replace(/^\. /, "");
      const said = [to.what, kept].filter((s) => s !== "").join(". ");
      rest = said ? ` · ${said}` : "";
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

const BLOCK = new RegExp(`^\`\`\`${TIME_BLOCK}[ \\t]*\\r?\\n(?:[^\`]*\\r?\\n)?\`\`\`[ \\t]*(\\r?\\n|$)`, "m");

/** The old code block becomes ordinary lines, newest first, so nothing it showed is lost. */
export function withoutTimeBlock(text: string, sessions: readonly Entry[]): string {
  const eol = eolOf(text);
  const lines = [...sessions].sort((a, b) => b.start.localeCompare(a.start)).map((e) => taskLine(e) + eol).join("");
  return text.replace(BLOCK, () => lines);
}
