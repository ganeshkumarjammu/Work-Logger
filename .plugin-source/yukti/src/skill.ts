import { eolOf, outsideCode } from "../../shared/sections";

/** How a routine gets better: a number if it has one, one question after each time, and both shown at the next start. Pure: text in, text out. */
export interface Skill {
  /** "My test" or "I measure". */
  label: string;
  /** "10 serves: how many go in?" "" when there's no number to ask for. */
  test: string;
  /** The question of its kind. "" = what to do better next time. */
  ask: string;
  /** It has the parts of a kind, filled in or not. */
  kind: boolean;
  /** Oldest first. */
  scores: { day: string; score: string }[];
  /** Your newest answer. `fix` = something to do better. */
  last: { day: string; words: string; fix: boolean } | null;
}

/** One "# Kind" of the template. */
export interface Kind {
  name: string;
  body: string;
  ask: string;
  /** An example of its number. Null = this kind has none. */
  example: string | null;
}

export const FIX = "One thing to do better next time?";

const TEST = /^\*\*(My test|I measure):\*\*[ \t]*(.*)$/;
const ASK = /^\*\*Ask me after:\*\*[ \t]*(.*)$/;
const DAY = /^### (\d{4}-\d{2}-\d{2})\s*$/;
const SCORE = /^- \*\*Score:\*\* (.+)$/;
const SAID = /^- \*\*(Next time|Answer):\*\* (.+)$/;
const CODE = /{{\s*(\w+)\s*(?::\s*([^}]*?)\s*)?}}/g;

export function parseSkill(text: string): Skill {
  const lines = text.split(/\r?\n/);
  const open = outsideCode(lines);
  const scores = new Map<string, string>();
  const out: Skill = { label: "", test: "", ask: "", kind: false, scores: [], last: null };
  let day = "";
  lines.forEach((l, i) => {
    if (open[i] !== true) return;
    if (/^#{1,3}\s/.test(l)) day = DAY.exec(l)?.[1] ?? "";
    const test = TEST.exec(l);
    const ask = ASK.exec(l);
    if (test || ask) out.kind = true;
    if (test && out.test === "") {
      out.label = test[1] ?? "";
      out.test = test[2]?.trim() ?? "";
    }
    if (ask && out.ask === "") out.ask = ask[1]?.trim() ?? "";
    if (day === "") return;
    const score = SCORE.exec(l)?.[1]?.trim();
    if (score) scores.set(day, score);
    const said = SAID.exec(l);
    if (said && (out.last === null || day >= out.last.day)) out.last = { day, words: (said[2] ?? "").trim(), fix: said[1] === "Next time" };
  });
  out.scores = [...scores].sort(([a], [z]) => a.localeCompare(z)).map(([d, score]) => ({ day: d, score }));
  return out;
}

/** What goes under the day in the note. */
export const skillWords = (note: string, score: string, said: string, fix: boolean): string =>
  [note.trim(), score && `- **Score:** ${score}`, said && `- **${fix ? "Next time" : "Answer"}:** ${said}`].filter((x) => x !== "").join("\n");

/** Every "# Kind" with parts under it. Words before the first one, and a heading without parts, are yours. */
export function parseKinds(template: string): Kind[] {
  const lines = template.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").split(/\r?\n/);
  const open = outsideCode(lines);
  const starts = lines.flatMap((l, i) => (open[i] === true && /^# \S/.test(l) ? [i] : []));
  return starts.flatMap((at, n) => {
    const whole = lines.slice(at + 1, starts[n + 1] ?? lines.length);
    const first = whole.findIndex((l) => /^## \S/.test(l));
    if (first < 0) return [];
    const body = whole.slice(first).join("\n").trim();
    const code = [...body.matchAll(CODE)].find((m) => m[1] === "test");
    return [{ name: (lines[at] ?? "").slice(2).trim(), body, ask: parseSkill(body).ask, example: code ? (code[2] ?? "") : null }];
  });
}

/** A kind's parts with their codes filled. */
export function fillKind(body: string, o: { title: string; date: string; test: string }): string {
  const codes: Record<string, string> = o;
  return body.replace(CODE, (whole, key: string) => codes[key] ?? whole).replace(/[ \t]+$/gm, "").trim();
}

/** Its parts go above your notes. A part that's already there stays as it is, so it can run twice. `own` = headings the routine's note uses itself, the summary first. */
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
