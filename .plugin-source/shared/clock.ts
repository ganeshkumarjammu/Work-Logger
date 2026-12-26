/** Reading and writing times of day. Pure. */

const pad = (n: number): string => String(n).padStart(2, "0");

/**
 * Loose typing → "HH:MM". Accepts "930", "9:30", "9.30", "14 30", "9", "9pm", "9:30 am".
 * Returns the text unchanged when it can't be read, so the form can say so.
 */
export function normalizeTime(raw: string): string {
  const t = raw.trim().toLowerCase();
  if (!t) return "";
  const m = /^(\d{1,2})(?:[:.\s]?(\d{2}))?\s*([ap])?\.?m?\.?$/.exec(t);
  if (!m) return raw;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (m[3]) {
    if (h < 1 || h > 12) return raw;
    h = (h % 12) + (m[3] === "p" ? 12 : 0);
  }
  return h > 23 || min > 59 ? raw : `${pad(h)}:${pad(min)}`;
}

export const isTime = (s: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** "23:55" + 10 → "00:05". */
export function shiftTime(hhmm: string, minutes: number): string {
  if (!isTime(hhmm)) return hhmm;
  const total = (((Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) + minutes) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

export function clockOf(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** That time on the same day as `day`. */
export function onDay(day: number, hhmm: string): number {
  const d = new Date(day);
  d.setHours(Number(hhmm.slice(0, 2)), Number(hhmm.slice(3)), 0, 0);
  return d.getTime();
}

const nextDay = (ms: number, by: number): number => {
  const d = new Date(ms);
  d.setDate(d.getDate() + by);
  return d.getTime();
};

/** The last time the clock showed this, up to now. 23:50 typed at 00:10 is yesterday. */
export function lastTime(hhmm: string, now: number): number {
  const at = onDay(now, hhmm);
  return at > now ? nextDay(at, -1) : at;
}

/** The first time the clock shows this after `from`. */
export function nextTime(hhmm: string, from: number): number {
  const at = onDay(from, hhmm);
  return at <= from ? nextDay(at, 1) : at;
}

/** How far apart a start and an end may be before it's surely a typing mistake. */
const LONGEST = 16 * 3_600_000;

export type Span = { ok: true; start: number; end: number | null } | { ok: false; field: "start" | "end"; message: string };

/**
 * A start and an optional end, as typed. Minutes are whole, so a start left at "now" isn't in the past;
 * `keep` holds the exact moments behind the times shown, so an untouched field loses nothing.
 */
export function readSpan(start: string, end: string, now: number, keep: { start?: number; end?: number } = {}): Span {
  const s = normalizeTime(start);
  const e = normalizeTime(end);
  if (!isTime(s)) return { ok: false, field: "start", message: "Write a start time like 14:30." };
  if (e !== "" && !isTime(e)) return { ok: false, field: "end", message: "Write an end time like 15:00, or leave it empty." };
  const from = keep.start !== undefined && clockOf(keep.start) === s ? keep.start : lastTime(s, now);
  if (e === "") return { ok: true, start: from, end: null };
  const to = keep.end !== undefined && clockOf(keep.end) === e && keep.end > from ? keep.end : nextTime(e, from);
  if (to - from > LONGEST) return { ok: false, field: "end", message: "The end is before the start." };
  return { ok: true, start: from, end: to };
}

/** "45 min", "1h 05m": the way time is written in your notes. */
export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  return h > 0 ? `${h}h ${pad(minutes % 60)}m` : `${minutes} min`;
}

/** "12:34" or "1:02:03". */
export function ticking(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  return h > 0 ? `${h}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}
