import { eolOf, outsideCode } from "../../shared/sections";

/** The one question after each time. It fits every routine: a sport, a prayer, sleep, giving something up. */
export const QUESTION = "What will help me next time?";

/** Goes into a new routine's note. Yours, chosen in the settings, replaces it. */
export const ROUTINE_TEMPLATE = `## Getting better

**It goes well when:**
**What usually stops me:**
**How I'd teach a beginner:**
`;

const DAY = /^### (\d{4}-\d{2}-\d{2})\s*$/;
const SAID = /^- \*\*Next time:\*\* (.+)$/;

/** What goes under the day in the note. */
export const noteWords = (note: string, next: string): string => [note.trim(), next && `- **Next time:** ${next}`].filter((x) => x !== "").join("\n");

/** Your newest answer, to show when you start again. */
export function lastAnswer(text: string): string | null {
  const lines = text.split(/\r?\n/);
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
  const parts = template.replace(/\r\n/g, "\n").replace(/{{\s*(\w+)\s*}}/g, (whole, k: string) => codes[k] ?? whole).replace(/[ \t]+$/gm, "")
    .split(/^(?=## )/m).filter((p) => p.startsWith("## ") && !has.has(key(p.split("\n")[0] ?? "")));
  if (parts.length === 0) return text;
  const mine = new Set(own.slice(1).map(key));
  const at = lines.findIndex((l, i) => open[i] === true && mine.has(key(l)));
  const fresh = [...parts.map((p) => p.trim()).join("\n\n").split("\n"), ""];
  const eol = eolOf(text);
  if (at < 0) return [...text.trimEnd().split(/\r?\n/), "", ...fresh].join(eol);
  return [...lines.slice(0, at), ...fresh, ...lines.slice(at)].join(eol);
}
