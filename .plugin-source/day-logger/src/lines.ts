import { strong, timeFirst } from "../../shared/day-line";
import { eolOf, insertUnderHeading, type LogOrder } from "../../shared/sections";
import { KIND_INFO, type Kind } from "./data";

/** The lines Day Logger writes. Pure: text in, text out. */

export interface Parts {
  time: string;
  text: string;
  /** null = one moment. */
  minutes: number | null;
  /** Ready-made links. */
  task?: string;
  running?: boolean;
  /** Write the length as "[mins:: 45]". */
  field?: boolean;
}

/** "- 12:10-12:40 · 30m · **Wrote the report** ([[Portfolio]])" */
export const formatLine = (p: Parts): string => `- ${timeFirst(p)}${strong(p.text)}${p.task ? ` (${p.task})` : ""}`;

/** "- 12:10 · 📝 **Note:** weekly summary by script #idea" */
export function noteLine(kind: Exclude<Kind, "activity">, time: string, text: string, task: string, tag: string): string {
  const { mark, label } = KIND_INFO[kind];
  return `- ${timeFirst({ time, minutes: null })}${mark} **${label}:** ${text}${task ? ` (${task})` : ""}${tag ? ` #${tag}` : ""}`;
}

export const oneLine = (text: string): string => text.trim().replace(/\s*\n\s*/g, " ");

/** What you wrote about it, each on its own line below. Nothing written = nothing there. */
export const below = (s: { why: string; details: string }, result = ""): string =>
  ([["Why", s.why], ["Details", s.details], ["Result", result]] as const).filter(([, x]) => x && x.trim() !== "").map(([k, x]) => `\n\t- ${k}: ${oneLine(x)}`).join("");

export interface Finish {
  heading: string;
  /** The running line, with what's below it, word for word. */
  running: string | null;
  /** The new one, with what's below it. */
  done: string;
  /** When it began: "10:00", or with its date in a task note. */
  start: string;
  /** How the new line begins: "10:00-10:45 · 45m · ". */
  lead: string;
  order: LogOrder;
}

/** Completes a running line, or corrects it. Words you added or changed stay, on the line and below it. */
export function finishLine(data: string, f: Finish): string {
  if (f.running === null) return insertUnderHeading(data, f.heading, f.done, f.order);
  const lines = data.split(/\r?\n/);
  const [head = "", ...kids] = f.running.split("\n");
  const [done = "", ...fresh] = f.done.split("\n");
  const was = /(?:\d{4}-\d{2}-\d{2} )?\d{2}:\d{2}/.exec(head)?.[0] ?? f.start;
  // Reworded by you, also when it was written by a version before 2.9.
  const opening = new RegExp(`^- [\`*_=]{0,2}${was}[\`*_=]{0,2} (?:· ▶ running · |▶ )`);
  const same = lines.findIndex((l) => l.trimEnd() === head.trimEnd());
  const longer = same >= 0 ? same : lines.findIndex((l) => l.startsWith(head));
  const at = longer >= 0 ? longer : lines.findIndex((l) => opening.test(l));
  if (at < 0) return insertUnderHeading(data, f.heading, f.done, f.order);
  const old = lines[at] ?? "";
  const line = same >= 0 ? done : longer >= 0 ? done + old.slice(head.length) : `- ${f.lead}${old.replace(opening, "").replace(/ ([`*_=]{0,2})running\1(?=\s|$)/, "")}`;
  let end = at + 1;
  while (end < lines.length && /^\s+\S/.test(lines[end] ?? "")) end++;
  const mine = lines.slice(at + 1, end);
  const block = [line, ...mine, ...fresh.filter((k) => !kids.includes(k) && !mine.includes(k))];
  lines.splice(at, end - at, ...(was === f.start ? block : []));
  const text = lines.join(eolOf(data));
  // The start was corrected, so it goes where it now belongs.
  return was === f.start ? text : insertUnderHeading(text, f.heading, block.join("\n"), f.order);
}
