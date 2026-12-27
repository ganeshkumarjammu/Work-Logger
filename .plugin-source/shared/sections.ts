/** Finding and changing single lines in a note. Pure text in, text out: no Obsidian here, so it runs under plain tests. */

/** Time may be wrapped in a style: `14:30`, **14:30**, _14:30_, ==14:30== or plain. */
const TIME_KEY = /^\s*[-*+]\s+[`*_=[(]{0,4}((?:\d{4}-\d{2}-\d{2} )?\d{2}:\d{2})(?!\d)/;
const SECTION_END = /^(#{1,6}\s|>|(?:-{3,}|\*{3,}|_{3,})\s*$)/;
const BULLET = /^\s*[-*]\s/;
const EMPTY_BULLET = /^\s*[-*]\s*$/;

export const eolOf = (text: string): "\r\n" | "\n" => (text.includes("\r\n") ? "\r\n" : "\n");

const timeKey = (line: string): string | null => TIME_KEY.exec(line)?.[1] ?? null;
const exactKey = (h: string): string => h.trim().replace(/\s+/g, " ").toLowerCase();
const headingText = (line: string): string | null => /^#{1,6}\s+(.*)$/.exec(line.trim())?.[1] ?? null;
/** Letters and digits only: "☀️ Karma: Log" → "karma log". */
const looseKey = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** "Log" typed without its marks is still a heading. */
export const asHeading = (s: string, fallback: string): string => {
  const t = s.trim();
  if (t === "") return fallback;
  return /^#{1,6}\s+\S/.test(t) ? t : `## ${t.replace(/^#+\s*/, "")}`;
};

/**
 * The exact heading first. Otherwise one whose words end with the wanted words,
 * so "## Log" finds "## ☀️ Karma: Log" (but not "## Backlog"). -1 when there is none. Code blocks are skipped.
 */
export function findHeading(lines: readonly string[], heading: string): number {
  const open = outsideCode(lines);
  const wanted = exactKey(heading);
  const exact = lines.findIndex((l, i) => open[i] === true && exactKey(l) === wanted);
  if (exact !== -1) return exact;
  const want = looseKey(headingText(heading) ?? heading);
  if (!want) return -1;
  return lines.findIndex((l, i) => {
    const t = open[i] === true ? headingText(l) : null;
    if (t === null) return false;
    const k = looseKey(t);
    return k === want || k.endsWith(` ${want}`);
  });
}

/** For each line: is it ordinary text, not inside properties or a code block? */
export function outsideCode(lines: readonly string[]): boolean[] {
  let fence: string | null = null;
  let props = lines[0]?.trim() === "---";
  return lines.map((l, i) => {
    if (props) {
      if (i > 0 && l.trim() === "---") props = false;
      return false;
    }
    const mark = /^\s*(`{3,}|~{3,})/.exec(l)?.[1]?.slice(0, 3) ?? null;
    if (mark !== null && (fence === null || fence === mark)) {
      fence = fence === null ? mark : null;
      return false;
    }
    return fence === null;
  });
}

/** Where a section's own list ends: the next heading, quote or rule. */
function sectionEnd(lines: readonly string[], heading: number): number {
  for (let i = heading + 1; i < lines.length; i++) if (SECTION_END.test(lines[i] ?? "")) return i;
  return lines.length;
}

/** The two "auto"s follow the list that's there, so an old list never gets mixed up. They differ only while it's too short to tell. */
export type LogOrder = "oldest" | "newest" | "auto-oldest" | "auto-newest";

/** Puts a timed line, with anything below it, in its place in the list under a heading. A missing heading is added at the end. */
export function insertUnderHeading(data: string, heading: string, line: string, order: LogOrder = "oldest"): string {
  const eol = eolOf(data);
  const block = line.split("\n");
  const lines = data.split(/\r?\n/);
  const h = findHeading(lines, heading);
  if (h === -1) {
    const body = data.replace(/\s+$/, "");
    return `${body}${body.length > 0 ? eol + eol : ""}${heading.trim()}${eol}${block.join(eol)}${eol}`;
  }
  const end = sectionEnd(lines, h);
  for (let i = h + 1; i < end; i++) {
    if (EMPTY_BULLET.test(lines[i] ?? "")) {
      lines.splice(i, 1, ...block);
      return lines.join(eol);
    }
  }
  const key = timeKey(line);
  const timed: { at: number; key: string }[] = [];
  let lastBullet = h;
  for (let i = h + 1; i < end; i++) {
    const l = lines[i] ?? "";
    if (!BULLET.test(l)) continue;
    lastBullet = i;
    const k = timeKey(l);
    if (k !== null) timed.push({ at: i, key: k });
  }
  const first = timed[0];
  const last = timed[timed.length - 1];
  const lean = first === undefined || last === undefined ? 0 : first.key.localeCompare(last.key);
  const newest = order === "newest" || (order === "auto-newest" && lean >= 0) || (order === "auto-oldest" && lean > 0);
  const before = key === null ? undefined : timed.find((t) => (newest ? t.key < key : t.key > key));
  if (before) lines.splice(before.at, 0, ...block);
  else {
    // An intro line under the heading keeps its place above the list.
    let at = lastBullet + 1;
    if (lastBullet === h) while (at < end && (lines[at] ?? "").trim() !== "") at += 1;
    lines.splice(at, 0, ...block);
  }
  return lines.join(eol);
}

/** Swaps one whole line, or null if it's no longer there word for word. */
export function replaceLine(data: string, oldLine: string, newLine: string | null): string | null {
  const eol = eolOf(data);
  const lines = data.split(/\r?\n/);
  const want = oldLine.trimEnd();
  const i = lines.findIndex((l) => l.trimEnd() === want);
  if (i === -1) return null;
  lines.splice(i, 1, ...(newLine === null ? [] : [newLine]));
  return lines.join(eol);
}
