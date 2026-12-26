import { PRIORITIES, STATUSES, cleanFieldText, type Priority, type StatusKey, type TaskPatch } from "./model";

/** `- [ ] x`, `* [/] x`, `1. [!] x`, and the same inside callouts/quotes (`> - [ ] x`). */
export const TASK_LINE = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)(.)(\].*)$/;
const TASK_PREFIX = /^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[.\]\s*/;
/** A field may hold a link, `[project:: [[Name]]]`: its brackets belong to the field, not to the title. */
const FIELD = /[[(]([\w-]+)::\s*((?:\[\[[^\]]*\]\]|[^\])])*)[\])]/g;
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
    case "?":
      return "someday";
    default:
      return "open";
  }
}

const NOTE_STATUS: Readonly<Record<string, StatusKey>> = {
  open: "open", todo: "open", "to-do": "open", waiting: "open", someday: "someday",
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
  // ABCD (A must · B should · C nice · D delegate) is read too, so notes keep their own scale.
  if (v === "high" || v === "highest" || v === "urgent" || v === "p1" || v === "a") return "high";
  if (v === "medium" || v === "med" || v === "p2" || v === "b") return "medium";
  if (v === "low" || v === "lowest" || v === "p3" || v === "c" || v === "d") return "low";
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

export function parseScheduled(text: string): string | null {
  return dateFrom(inlineField(text, "scheduled")) ?? /⏳\s*(\d{4}-\d{2}-\d{2})/u.exec(text)?.[1] ?? null;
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

/** An empty slot from a template: no words once the checkbox, fields, tags and empty links are gone. */
export function isBlankTask(raw: string): boolean {
  const rest = raw
    .replace(TASK_PREFIX, "")
    .replace(FIELD, "")
    .replace(/[📅⏳🛫➕✅❌]\s*\d{4}-\d{2}-\d{2}/gu, "")
    .replace(/#[\w/-]+/g, "")
    .replace(BLOCK_ID, "");
  return !/[\p{L}\p{N}]/u.test(rest);
}

/** `- [ ] [[Task note]]` and nothing else: the note's name. Such a line only points to a task that has its own card. */
export function linkOnlyTarget(raw: string): string | null {
  const rest = raw.replace(TASK_PREFIX, "").replace(FIELD, "").replace(/[📅⏳🛫➕✅❌]\s*\d{4}-\d{2}-\d{2}/gu, "").replace(BLOCK_ID, "").trim();
  return /^\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]$/.exec(rest)?.[1]?.trim() ?? null;
}

/** `- [>]` means "carried to another day". The new copy is the live one, so this line isn't a task any more. */
export const isMoved = (symbol: string | undefined): boolean => symbol === ">";

/**
 * What you type in a time field, in minutes: hhmm ("0130", "130"), hh:mm ("1:30"), or "1h 30m".
 * One or two digits are minutes ("45"). Null when it isn't a time.
 */
export function parseClock(text: string): number | null {
  const v = text.trim();
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(v) ?? /^(\d{1,2})(\d{2})$/.exec(v);
  if (!m) return parseEst(v) || null;
  const mins = Number(m[2]);
  return mins > 59 ? null : Number(m[1]) * 60 + mins || null;
}

/** "3d", "1.5 days", "2w" (a week is 7 days). Null when the time isn't given in days. */
export function parseDays(value: unknown): number | null {
  const m = typeof value === "string" ? /^(\d+(?:\.\d+)?)\s*(d|days?|w|weeks?)$/i.exec(value.trim()) : null;
  const n = Number(m?.[1] ?? 0) * (m?.[2]?.toLowerCase().startsWith("w") ? 7 : 1);
  return n > 0 ? n : null;
}

export const formatDays = (days: number): string => `${days} ${days === 1 ? "day" : "days"}`;

/** A task's time in the unit it was given in. */
export const formatTaskTime = (t: { estMinutes: number | null; estDays: number | null }): string | null =>
  t.estDays !== null ? formatDays(t.estDays) : t.estMinutes ? formatEst(t.estMinutes) : null;

/** "1h 5m" back to minutes. */
export const minutesOf = (s: string): number => Number(/(\d+)h/.exec(s)?.[1] ?? 0) * 60 + Number(/(\d+)m/.exec(s)?.[1] ?? 0);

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

const fieldPattern = (keys: string): RegExp => new RegExp(`\\s*[[(](?:${keys})::[^\\])]*[\\])]`, "gi");
const SCHEDULED_MARKERS = /\s*⏳\s*\d{4}-\d{2}-\d{2}/gu;

export function scheduledToken(day: string, fmt: FieldFormat): string {
  return fmt === "emoji" ? `⏳ ${day}` : `[scheduled:: ${day}]`;
}

function applyScheduled(line: string, day: string | null, fmt: FieldFormat): string {
  const next = line.replace(fieldPattern("scheduled"), "").replace(SCHEDULED_MARKERS, "");
  return day === null ? next : appendToken(next, scheduledToken(day, fmt));
}

export function dueToken(day: string, fmt: FieldFormat): string {
  return fmt === "emoji" ? `📅 ${day}` : `[due:: ${day}]`;
}

function applyDue(line: string, day: string | null, fmt: FieldFormat): string {
  const next = line.replace(fieldPattern("due"), "").replace(/\s*📅\s*\d{4}-\d{2}-\d{2}/gu, "");
  return day === null ? next : appendToken(next, dueToken(day, fmt));
}

function applyMinutes(line: string, keys: string, key: string, minutes: number | null): string {
  const next = line.replace(fieldPattern(keys), "");
  return minutes === null ? next : appendToken(next, `[${key}:: ${formatEst(minutes).replace(" ", "")}]`);
}

/** Nothing left after a correction means no field at all. */
export function spentAfter(now: number | null, add: number): number | null {
  const sum = (now ?? 0) + add;
  return sum > 0 ? sum : null;
}

export function parseSpent(text: string): number | null {
  return parseEst(inlineField(text, "spent"));
}

/** Every change of a patch in one rewrite of the line, so a task is never half-updated. */
export function applyPatch(line: string, patch: TaskPatch, today: string, fmt: FieldFormat): string {
  let next = line;
  if (patch.scheduled !== undefined) next = applyScheduled(next, patch.scheduled, fmt);
  if (patch.due !== undefined) next = applyDue(next, patch.due, fmt);
  if (patch.estDays !== undefined) next = appendToken(applyMinutes(next, "est|estimate", "est", null), `[est:: ${patch.estDays}d]`);
  else if (patch.estMinutes !== undefined) next = applyMinutes(next, "est|estimate", "est", patch.estMinutes);
  if (patch.addSpent) next = applyMinutes(next, "spent", "spent", spentAfter(parseSpent(next), patch.addSpent));
  if (patch.why !== undefined) next = appendToken(next.replace(fieldPattern("why"), ""), `[why:: ${cleanFieldText(patch.why)}]`);
  // Leaving a list for any other status clears its name, so it can't reappear there later.
  const list = patch.list !== undefined ? patch.list : patch.status !== undefined && patch.status !== "someday" ? null : undefined;
  if (list !== undefined) {
    next = next.replace(fieldPattern("list"), "");
    if (list !== null) next = appendToken(next, `[list:: ${list}]`);
  }
  if (patch.status !== undefined) next = applyStatus(next, patch.status, today, fmt);
  return next;
}

export const TIME_BLOCK = "task-hub-time";
