import type { Cheer } from "../../shared/bloom";
import { formatEst } from "./parse";
import { activePractices, isDue, runNow, type Practice, type PracticeBook } from "./practice-log";

/** Where the tick is now, before the list is drawn again. */
export function tickPlace(root: ParentNode, id: string): DOMRect | null {
  const el = root.querySelector(`[data-fk="row-check-${CSS.escape(id)}"], [data-fk="check-${CSS.escape(id)}"], [data-fk="prac-${CSS.escape(id)}"]`);
  return el?.getBoundingClientRect() ?? null;
}

/** A routine done, ticked or timed. Your run of days is said first; when there's none yet, simply that it's done. */
export function routineCheer(book: PracticeBook, p: Practice, today: string, minutes: number): Cheer {
  const run = runNow(book, p, today);
  const left = activePractices(book, today).filter((x) => isDue(book, x, today)).length;
  return {
    head: run > 1 ? `${run} ${p.schedule.kind === "daily" ? "days" : "times"} in a row!` : "Routine done",
    what: minutes > 0 ? `${p.name}, ${formatEst(minutes)}` : p.name,
    note: left === 0 ? "All routines for today are done" : p.why ? `For: ${p.why}` : `${left} more today`,
    from: 0, to: 1, big: left === 0 || [7, 21, 30, 50, 100, 200, 365].includes(run),
  };
}
