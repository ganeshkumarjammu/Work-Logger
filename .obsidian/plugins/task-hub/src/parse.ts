import { PRIORITIES, STATUSES, type Priority, type StatusKey } from "./model";

/** `- [ ] x`, `* [/] x`, `1. [!] x`, and the same inside callouts/quotes (`> - [ ] x`). */
export const TASK_LINE = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)(.)(\].*)$/;
const TASK_PREFIX = /^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[.\]\s*/;
const FIELD = /[[(]([\w-]+)::\s*([^\])]*)[\])]/g;
const DATE = /\d{4}-\d{2}-\d{2}/;
const BLOCK_ID = /(\s\^[\w-]+)$/;
const PRIORITY_MARKERS = /\s*(?:[⏫🔺🔼🔽⏬]|#priority\/\w+)/gu;
const PRIORITY_FIELD = /\s*[[(]priority::[^\])]*[\])]/gi;
const COMPLETION_MARKERS = /\s*(?:[[(]completion::[^\])]*[\])]|✅\s*\d{4}-\d{2}-\d{2})/gu;

export type FieldFormat = "dataview" | "emoji";

export function symbolToStatus(symbol: string | undefined): StatusKey {
  switch (symbol) {
    case "x":
    case "X":
      return "done";
    case "!":
      return "now";
    case "/":
      return "doing";
    case "-":
      return "cancelled";
    default:
      return "open";
  }
}

const NOTE_STATUS: Readonly<Record<string, StatusKey>> = {
  open: "open", todo: "open", "to-do": "open", waiting: "open", someday: "open",
  now: "now", "do-now": "now", next: "now",
  "in-progress": "doing", doing: "doing", active: "doing", progress: "doing",
  done: "done", complete: "done", completed: "done",
  cancelled: "cancelled", canceled: "cancelled", dead: "cancelled",
};

export function noteValueToStatus(value: unknown): StatusKey {
  if (typeof value === "boolean") return value ? "done" : "open";
  if (typeof value !== "string") return "open";
  return NOTE_STATUS[value.trim().toLowerCase()] ?? "open";
}

export function inlineField(text: string, key: string): string | null {
  for (const m of text.matchAll(FIELD)) {
    if (m[1]?.toLowerCase() === key) return m[2]?.trim() ?? null;
  }
  return null;
}

export function priorityFrom(value: unknown): Priority {
  if (typeof value !== "string") return "none";
  const v = value.trim().toLowerCase();
  if (v === "high" || v === "highest" || v === "urgent" || v === "p1") return "high";
  if (v === "medium" || v === "med" || v === "p2") return "medium";
  if (v === "low" || v === "lowest" || v === "p3") return "low";
  return "none";
}

export function parsePriority(text: string): Priority {
  const field = inlineField(text, "priority");
  if (field) return priorityFrom(field);
  if (/[⏫🔺]|#priority\/high\b/u.test(text)) return "high";
  if (/🔼|#priority\/medium\b/u.test(text)) return "medium";
  if (/[🔽⏬]|#priority\/low\b/u.test(text)) return "low";
  return "none";
}

export function dateFrom(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return DATE.exec(value)?.[0] ?? null;
}

export function parseDue(text: string): string | null {
  return dateFrom(inlineField(text, "due")) ?? /📅\s*(\d{4}-\d{2}-\d{2})/u.exec(text)?.[1] ?? null;
}

export function parseCompletion(text: string): string | null {
  return dateFrom(inlineField(text, "completion")) ?? /✅\s*(\d{4}-\d{2}-\d{2})/u.exec(text)?.[1] ?? null;
}

/** "45m", "2h", "1h30m", "1.5h" or a bare number of minutes. */
export function parseEst(value: unknown): number | null {
  if (typeof value === "number" && value > 0) return Math.round(value);
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (/^\d+$/.test(v)) return Number(v);
  const m = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/.exec(v);
  if (!m || (!m[1] && !m[2])) return null;
  return Math.round(Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0));
}

export function formatEst(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Human title: no checkbox, fields, date emojis, priority markers or block ids; links shown as text. */
export function cleanTitle(raw: string): string {
  const t = raw
    .replace(TASK_PREFIX, "")
    .replace(FIELD, "")
    .replace(/[📅⏳🛫➕✅❌]\s*\d{4}-\d{2}-\d{2}/gu, "")
    .replace(PRIORITY_MARKERS, "")
    .replace(BLOCK_ID, "")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\*\*|__/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return t.length > 0 ? t : "(untitled task)";
}

/** `- [ ]` with nothing after it: a template placeholder, not a task. */
export function isBlankTask(raw: string): boolean {
  return raw.replace(TASK_PREFIX, "").trim() === "";
}

/** `- [ ] [[Some task]]` (optionally ✅ date): the line only points at a note. Returns the link target. */
export function linkOnlyTarget(raw: string): string | null {
  const body = raw.replace(TASK_PREFIX, "").replace(COMPLETION_MARKERS, "").trim();
  return /^\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]$/.exec(body)?.[1]?.trim() ?? null;
}

/**
 * Adds `line` at the end of the section under `heading` (by name, any level), before an empty `- [ ]` placeholder.
 * Adds the heading at the end of the note if it is missing.
 */
export function insertUnderHeading(content: string, heading: string, line: string): string {
  const name = heading.replace(/^#+\s*/, "").trim();
  const lines = content.split("\n");
  const at = lines.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#+\s*/, "").trim() === name);
  if (at === -1) return `${content.replace(/\s*$/, "")}\n\n${heading.startsWith("#") ? heading : `## ${heading}`}\n${line}\n`;
  let end = lines.length;
  for (let j = at + 1; j < lines.length; j++) {
    if (/^#{1,6}\s/.test(lines[j] ?? "")) {
      end = j;
      break;
    }
  }
  let k = end - 1;
  while (k > at && (lines[k] ?? "").trim() === "") k--;
  while (k > at && isBlankTask(lines[k] ?? "") && TASK_LINE.test(lines[k] ?? "")) k--;
  lines.splice(k + 1, 0, line);
  return lines.join("\n");
}

function appendToken(line: string, token: string): string {
  const id = BLOCK_ID.exec(line);
  const body = id ? line.slice(0, id.index) : line;
  return `${body.trimEnd()} ${token}${id ? id[1] : ""}`;
}

export function applyStatus(line: string, status: StatusKey, today: string, fmt: FieldFormat): string {
  let next = line.replace(TASK_LINE, (_m, head: string, _s: string, tail: string) => `${head}${STATUSES[status].symbol}${tail}`);
  next = next.replace(COMPLETION_MARKERS, "");
  if (status === "done") next = appendToken(next, fmt === "emoji" ? `✅ ${today}` : `[completion:: ${today}]`);
  return next;
}

export function applyPriority(line: string, priority: Priority, fmt: FieldFormat): string {
  const stripped = line.replace(PRIORITY_FIELD, "").replace(PRIORITY_MARKERS, "");
  if (priority === "none") return stripped;
  return appendToken(stripped, fmt === "emoji" ? PRIORITIES[priority].emoji : `[priority:: ${priority}]`);
}
