import { eolOf, findHeading, insertUnderHeading, outsideCode } from "../../shared/sections";

/** The one question after each time. It fits every routine: a sport, a prayer, sleep, giving something up. */
export const QUESTION = "What will help me next time?";

const TRY = "## Try next";
const WORKS = "## What works";
const FAILS = "## What doesn't work";

/** Goes into a new routine's note. Yours, chosen in the settings, replaces it. */
export const ROUTINE_TEMPLATE = `${TRY}\n- \n\n## How to do it\n1. \n\n${WORKS}\n- \n\n${FAILS}\n- \n`;

/** What one session taught you: did the thing you tried help, and what to try after it. */
export interface Lesson {
  tried: string | null;
  helped: boolean | null;
  next: string;
}

/** Did you say anything at all? */
export const hasLesson = (l: Lesson): boolean => l.next !== "" || (l.tried !== null && l.helped !== null);

const DAY = /^### (\d{4}-\d{2}-\d{2})\s*$/;
/** Yukti 2.3 and 2.4 kept the answer under its day. */
const SAID = /^- \*\*Next time:\*\* (.+)$/;

const EMPTY = /^\s*(?:(?:[-*+]|\d+[.)])\s*)?(?:\[.\]\s*)?$/;
const ITEM = /^\s*(?:(?:[-*+]|\d+[.)])\s+)?(?:\[.\]\s+)?(.+?)\s*$/;
const ASIDE = /^\s*(?:>|%%|<!--)/;
const indent = (l: string): number => /^\s*/.exec(l)?.[0].length ?? 0;

/** The filled lines under a heading, with whatever is indented below each. Null when the heading isn't there. */
function itemsUnder(lines: readonly string[], heading: string): { at: number; size: number; words: string }[] | null {
  const h = findHeading(lines, heading);
  if (h < 0) return null;
  const out: { at: number; size: number; words: string }[] = [];
  for (let i = h + 1; i < lines.length && !/^#{1,6}\s/.test(lines[i] ?? ""); i++) {
    const l = lines[i] ?? "";
    if (EMPTY.test(l) || ASIDE.test(l)) continue;
    let size = 1;
    while ((lines[i + size] ?? "").trim() !== "" && indent(lines[i + size] ?? "") > indent(l)) size++;
    out.push({ at: i, size, words: ITEM.exec(l)?.[1] ?? "" });
    i += size - 1;
  }
  return out;
}

/** What you tried moves to the list it belongs in, and the next thing to try goes on top of its own. `own` as in withTemplate. */
export function withLesson(text: string, { tried, helped, next }: Lesson, own: readonly string[]): string {
  if (!hasLesson({ tried, helped, next })) return text;
  const eol = eolOf(text);
  const before = text.split(/\r?\n/);
  const missing = [TRY, WORKS, FAILS].filter((h) => findHeading(before, h) < 0).map((h) => `${h}\n- `);
  let out = withTemplate(text, missing.join("\n\n"), {}, own);
  if (tried !== null && helped !== null) {
    const lines = out.split(/\r?\n/);
    const all = itemsUnder(lines, TRY) ?? [];
    const it = all.find((x) => x.words === tried);
    const below = it ? lines.slice(it.at + 1, it.at + it.size) : [];
    if (it) lines.splice(it.at, it.size, ...(all.length === 1 ? ["- "] : []));
    const to = helped ? WORKS : FAILS;
    out = lines.join(eol);
    if (!(itemsUnder(lines, to) ?? []).some((x) => x.words === tried)) out = insertUnderHeading(out, to, [`- ${tried}`, ...below].join("\n"));
  }
  if (next === "") return out;
  const lines = out.split(/\r?\n/);
  const first = itemsUnder(lines, TRY)?.[0];
  if (first?.words === next) return out;
  if (!first) return insertUnderHeading(out, TRY, `- ${next}`);
  lines.splice(first.at, 0, `- ${next}`);
  return lines.join(eol);
}

/** The thing to try, to show when you start again. */
export function lastAnswer(text: string): string | null {
  const lines = text.split(/\r?\n/);
  const list = itemsUnder(lines, TRY);
  if (list) return list[0]?.words ?? null;
  const open = outsideCode(lines);
  let day = "";
  let last: { day: string; words: string } | null = null;
  for (const [i, l] of lines.entries()) {
    if (open[i] !== true) continue;
    if (/^#{1,3}\s/.test(l)) day = DAY.exec(l)?.[1] ?? "";
    const words = SAID.exec(l)?.[1]?.trim();
    if (day !== "" && words && (last === null || day >= last.day)) last = { day, words };
  }
  return last?.words ?? null;
}

/** The template's "## " parts go above your notes. A part that's already there stays as it is. `own` = headings the note uses itself, the summary first. */
export function withTemplate(text: string, template: string, codes: Readonly<Record<string, string>>, own: readonly string[]): string {
  const key = (l: string): string => l.trim().toLowerCase();
  const lines = text.split(/\r?\n/);
  const open = outsideCode(lines);
  const has = new Set([...lines.filter((l, i) => open[i] === true && /^## /.test(l)), ...own].map(key));
  const parts = template.replace(/\r\n/g, "\n").replace(/{{\s*(\w+)\s*}}/g, (whole, k: string) => codes[k] ?? whole).replace(/^(?!\s*(?:[-*+]|\d+[.)])[ \t]+$)(.*?)[ \t]+$/gm, "$1")
    .split(/^(?=## )/m).filter((p) => p.startsWith("## ") && !has.has(key(p.split("\n")[0] ?? "")));
  if (parts.length === 0) return text;
  const mine = new Set(own.slice(1).map(key));
  const at = lines.findIndex((l, i) => open[i] === true && mine.has(key(l)));
  const fresh = [...parts.map((p) => p.replace(/\n+$/, "")).join("\n\n").split("\n"), ""];
  const eol = eolOf(text);
  if (at < 0) return [...text.trimEnd().split(/\r?\n/), "", ...fresh].join(eol);
  return [...lines.slice(0, at), ...fresh, ...lines.slice(at)].join(eol);
}
