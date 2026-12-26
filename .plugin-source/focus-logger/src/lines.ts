import { eolOf, insertUnderHeading, replaceLine, type LogOrder } from "../../shared/sections";
import { KIND_INFO, type Kind, type PartStyle, type Settings } from "./data";

/** The lines Day Logger writes. Pure: text in, text out. */

const WRAP: Record<PartStyle, (s: string) => string> = {
  plain: (s) => s,
  bold: (s) => `**${s}**`,
  italic: (s) => `_${s}_`,
  code: (s) => `\`${s.replace(/`/g, "'")}\``,
  highlight: (s) => `==${s}==`,
};
const styled = (style: PartStyle, s: string): string => (s ? WRAP[style](s) : s);

export type LineStyle = Pick<Settings, "timeStyle" | "textStyle" | "durationStyle" | "customFormat"> & Partial<Pick<Settings, "minsField">>;

export interface Parts {
  time: string;
  text: string;
  duration?: string;
  /** The same length as a number. Left out while the timer runs. */
  minutes?: number;
  /** Ready-made links. */
  task?: string;
  running?: boolean;
}

/** Your own format wins over the three styles. Empty parts vanish along with their brackets. */
export function formatLine(s: LineStyle, p: Parts): string {
  const custom = s.customFormat.trim();
  const mins = s.minsField === true && p.minutes !== undefined ? ` [mins:: ${p.minutes}]` : "";
  if (!custom) {
    const dur = p.duration ? ` ${styled(s.durationStyle, p.duration)}` : "";
    return `- ${styled(s.timeStyle, p.time)}${mins} ${p.running ? "▶ " : ""}${styled(s.textStyle, p.text)}${dur}${p.task ? ` (${p.task})` : ""}`;
  }
  const values: Record<string, string> = { time: p.time, text: p.text, duration: p.duration ?? "", task: p.task ?? "" };
  const body = custom
    .replace(/\{(time|text|duration|task)\}/g, (_m, k: string) => values[k] ?? "")
    .replace(/\(\s*\)|\[\s*\]|``|\*\*\*\*|(?<![\w])__(?![\w])|====/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  return `${/^[-*+]\s/.test(body) ? body : `- ${body}`}${mins}`;
}

/** "- 12:10 💡 **Idea:** weekly summary by script #idea" */
export function noteLine(s: LineStyle, kind: Exclude<Kind, "activity">, time: string, text: string, task: string, tag: string): string {
  const { mark, label } = KIND_INFO[kind];
  return `- ${styled(s.timeStyle, time)} ${mark} **${label}:** ${text}${task ? ` (${task})` : ""}${tag ? ` #${tag}` : ""}`;
}

export const oneLine = (text: string): string => text.trim().replace(/\s*\n\s*/g, " ");

/** "Why: calm mind. Bring the book": the purpose and your notes, as one. */
export const saidOf = (s: { why: string; details: string }): string => [s.why ? `Why: ${oneLine(s.why)}` : "", oneLine(s.details)].filter((x) => x !== "").join(". ");

/** " — details ✔ outcome", any part may be empty. */
export function notes(details: string, outcome = ""): string {
  const parts = [oneLine(details), outcome ? `✔ ${oneLine(outcome)}` : ""].filter((p) => p !== "");
  return parts.length > 0 ? ` — ${parts.join(" ")}` : "";
}

export interface Finish {
  heading: string;
  /** The running line, word for word. */
  running: string | null;
  done: string;
  /** When it began: "10:00", or with its date in a task note. */
  start: string;
  /** What the new line shows: "10:00-10:45". */
  time: string;
  duration: string;
  order: LogOrder;
  /** Only corrected; it goes on running. */
  still?: boolean;
}

/** Completes a running line. Words you added or changed stay; only the time and the length are filled in. */
export function finishLine(data: string, f: Finish): string {
  const { running } = f;
  if (running !== null) {
    const was = /(?:\d{4}-\d{2}-\d{2} )?\d{2}:\d{2}/.exec(running)?.[0] ?? f.start;
    const same = replaceLine(data, running, f.done);
    // The start was corrected: take the line out and put it where it now belongs.
    if (same !== null) return was === f.start ? same : insertUnderHeading(replaceLine(data, running, null) ?? data, f.heading, f.done, f.order);
    const eol = eolOf(data);
    const lines = data.split(/\r?\n/);
    const longer = lines.findIndex((l) => l.startsWith(running));
    if (longer >= 0) {
      lines[longer] = f.done + (lines[longer] ?? "").slice(running.length);
      return lines.join(eol);
    }
    const mine = lines.findIndex((l) => l.includes("▶") && l.includes("running") && l.includes(was));
    if (mine >= 0) {
      const timed = (lines[mine] ?? "").replace(was, () => f.time);
      lines[mine] = f.still ? timed : timed.replace(/▶ ?/, "").replace("running", () => f.duration);
      return lines.join(eol);
    }
  }
  return insertUnderHeading(data, f.heading, f.done, f.order);
}
