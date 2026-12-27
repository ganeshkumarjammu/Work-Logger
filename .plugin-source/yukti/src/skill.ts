import { eolOf, outsideCode } from "../../shared/sections";

/** Getting better at a routine: one test with a number, one thing to fix, and both shown the next time you start. Pure: text in, text out. */
export interface Skill {
  /** "10 serves: how many go in?" "" when it isn't a skill to test. */
  test: string;
  /** Oldest first. */
  scores: { day: string; score: string }[];
  /** The newest thing you told yourself to do better. */
  next: { day: string; words: string } | null;
}

export const SKILL_TEMPLATE = `## Getting better

**My test:** {{test}}
**My biggest mistake now:**
**The 5-minute drill that fixes it:**

| Level | I can… | Reached |
| --- | --- | --- |
| 1 | do it with help | {{date}} |
| 2 | do it alone, slowly | |
| 3 | get 8 out of 10 in my test, on two different days | |
| 4 | do it when it counts: tired, or with people watching | |
| 5 | take a beginner from zero to level 2 | |

## Teach a beginner

- **First 10 minutes, I show them:**
- **The mistake they will make:**
- **How I fix it:**
- **Taught to (name, date, can they do it alone?):**
`;

const TEST = /^\*\*My test:\*\*[ \t]*(.*)$/;
const DAY = /^### (\d{4}-\d{2}-\d{2})\s*$/;
const SCORE = /^- \*\*Score:\*\* (.+)$/;
const NEXT = /^- \*\*Next time:\*\* (.+)$/;

export function parseSkill(text: string): Skill {
  const lines = text.split(/\r?\n/);
  const open = outsideCode(lines);
  const scores = new Map<string, string>();
  let test = "";
  let next: Skill["next"] = null;
  let day = "";
  lines.forEach((l, i) => {
    if (open[i] !== true) return;
    if (/^#{1,3}\s/.test(l)) day = DAY.exec(l)?.[1] ?? "";
    if (test === "") test = TEST.exec(l)?.[1]?.trim() ?? "";
    if (day === "") return;
    const score = SCORE.exec(l)?.[1]?.trim();
    if (score) scores.set(day, score);
    const words = NEXT.exec(l)?.[1]?.trim();
    if (words && (next === null || day >= next.day)) next = { day, words };
  });
  return { test, scores: [...scores].sort(([a], [z]) => a.localeCompare(z)).map(([d, score]) => ({ day: d, score })), next };
}

/** What goes under the day in the note. */
export const skillWords = (note: string, score: string, next: string): string =>
  [note.trim(), score && `- **Score:** ${score}`, next && `- **Next time:** ${next}`].filter((x) => x !== "").join("\n");

/** The template without its properties, title and codes. */
export function fillSkill(template: string, o: { title: string; date: string; test: string }): string {
  const codes: Record<string, string> = o;
  return template
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
    .replace(/^\s*# .*\r?\n/, "")
    .replace(/{{\s*(\w+)\s*}}/g, (whole, key: string) => codes[key] ?? whole)
    .replace(/[ \t]+$/gm, "")
    .trim();
}

/** Its parts go above your notes. A part that's already there stays as it is, so it can run twice. `own` = headings the routine's note uses itself. */
export function withSkill(text: string, body: string, own: readonly string[]): string {
  const eol = eolOf(text);
  const lines = text.split(/\r?\n/);
  const open = outsideCode(lines);
  const key = (l: string): string => l.trim().toLowerCase();
  const has = new Set([...lines.filter((l, i) => open[i] === true && /^## /.test(l)), ...own].map(key));
  const parts = body.split(/\r?\n(?=## )/).filter((p) => !has.has(key(p.split(/\r?\n/)[0] ?? "")));
  if (parts.length === 0 || parts.join("").trim() === "") return text;
  const mine = new Set(own.slice(1).map(key));
  const at = lines.findIndex((l, i) => open[i] === true && mine.has(key(l)));
  const fresh = [...parts.map((p) => p.trim()).join("\n\n").split("\n"), ""];
  if (at < 0) return [...text.trimEnd().split(/\r?\n/), "", ...fresh].join(eol);
  return [...lines.slice(0, at), ...fresh, ...lines.slice(at)].join(eol);
}
