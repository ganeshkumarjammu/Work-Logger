/** The one way a line looks in the daily note, for both plugins: all the time first, then what it was. "- 04:30-04:36 · 6m · **Prayer**" */

/** "6m", "1h 5m". */
export function short(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Any length written by `short`. */
export const SHORT = String.raw`(?:\d+h(?: \d+m)?|\d+m)`;
export const RUNNING = "▶ running";

/** `minutes` null = one moment. `field` writes the length as "[mins:: 6]" right after the time, where Work OS Logger and Dataview look for it. */
export function timeFirst(o: { time: string; minutes: number | null; running?: boolean; field?: boolean }): string {
  if (o.running === true) return `${o.time} · ${RUNNING} · `;
  if (o.minutes === null) return `${o.time} · `;
  return o.field === true ? `${o.time} [mins:: ${o.minutes}] ` : `${o.time} · ${short(o.minutes)} · `;
}

/** Many bold lines are hard to read, so only a short name is bold. */
export const strong = (words: string): string => (words.length > 60 || words === "" ? words : `**${words}**`);
