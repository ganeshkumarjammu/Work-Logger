import { formatEst } from "./parse";
import { activePractices, isDue, runNow, type Practice, type PracticeBook } from "./practice-log";

/** A short, honest reward: pieces fly from the tick you just made. Drawn here, nothing is loaded. */
const COLORS = ["green", "orange", "blue", "purple", "yellow", "pink"] as const;

/** Where the tick is now, before the list is drawn again. */
export function tickPlace(root: ParentNode, id: string): DOMRect | null {
  const el = root.querySelector(`[data-fk="row-check-${CSS.escape(id)}"], [data-fk="check-${CSS.escape(id)}"], [data-fk="prac-${CSS.escape(id)}"]`);
  return el?.getBoundingClientRect() ?? null;
}

/** `big` is for the end of the day's list. Someone who asks for less motion gets the message only. */
export function burst(doc: Document, at: DOMRect | null, big: boolean): void {
  const win = doc.defaultView;
  if (!win || win.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // A light tap on phones that can.
  win.navigator.vibrate?.(big ? [20, 60, 20] : 15);
  const x = at ? at.left + at.width / 2 : win.innerWidth / 2;
  const y = at ? at.top + at.height / 2 : win.innerHeight / 3;
  const layer = doc.body.createDiv({ cls: "th-burst", attr: { "aria-hidden": "true" } });
  const count = big ? 56 : 28;
  const reach = big ? 260 : 150;
  let longest = 0;
  const ring = layer.createSpan({ cls: "th-burst-ring" });
  ring.style.left = `${x}px`;
  ring.style.top = `${y}px`;
  ring.animate([{ transform: "translate(-50%, -50%) scale(0.3)", opacity: 0.9 }, { transform: "translate(-50%, -50%) scale(2.4)", opacity: 0 }], { duration: 450, easing: "ease-out", fill: "forwards" });
  for (let i = 0; i < count; i++) {
    const p = layer.createSpan({ cls: `th-burst-bit${i % 3 === 0 ? " is-long" : ""}` });
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    p.style.background = `var(--color-${COLORS[i % COLORS.length] ?? "green"})`;
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const far = reach * (0.45 + Math.random() * 0.55);
    const dx = Math.cos(angle) * far;
    const dy = Math.sin(angle) * far - reach * 0.25;
    const duration = (big ? 1700 : 1200) + Math.random() * 300;
    longest = Math.max(longest, duration);
    p.animate([
      { transform: "translate(-50%, -50%) scale(0.4)", opacity: 1, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${Math.round(Math.random() * 360)}deg) scale(1)`, opacity: 1, offset: 0.55, easing: "ease-in" },
      { transform: `translate(calc(-50% + ${dx * 1.1}px), calc(-50% + ${dy + reach * 0.45}px)) rotate(${Math.round(Math.random() * 720)}deg) scale(0.8)`, opacity: 0 },
    ], { duration, fill: "forwards" });
  }
  win.setTimeout(() => layer.remove(), longest + 50);
}

export interface Cheer {
  /** The big words: "3 of 10 done". */
  head: string;
  /** What you just did. */
  what: string;
  /** Why it mattered, or your run of days. */
  note: string;
  /** 0 to 1: the ring fills from `from` to `to`. */
  from: number;
  to: number;
  big: boolean;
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

const ROUND = 2 * Math.PI * 26;
let current: HTMLElement | null = null;

/** Pieces, and a card that says how far you got. It never takes a click and leaves by itself. The Undo line says the same to screen readers. */
export function cheer(doc: Document, at: DOMRect | null, c: Cheer): void {
  const win = doc.defaultView;
  if (!win) return;
  current?.remove();
  const still = win.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const card = doc.body.createDiv({ cls: `th-cheer-card${c.big ? " is-big" : ""}`, attr: { "aria-hidden": "true" } });
  current = card;
  const ring = card.createDiv({ cls: "th-cheer-ring" });
  const svg = ring.createSvg("svg", { attr: { viewBox: "0 0 64 64" } });
  const circle = (cls: string): SVGCircleElement => svg.createSvg("circle", { cls, attr: { cx: 32, cy: 32, r: 26 } });
  circle("is-track");
  const fill = circle("is-fill");
  fill.style.strokeDasharray = String(ROUND);
  fill.style.strokeDashoffset = String(ROUND * (1 - c.to));
  const tick = svg.createSvg("path", { attr: { d: "M21 33l8 8 15-17" } });
  tick.style.strokeDasharray = "40";
  const words = card.createDiv({ cls: "th-cheer-words" });
  words.createDiv({ cls: "th-cheer-head", text: c.head });
  words.createDiv({ cls: "th-cheer-what", text: c.what });
  if (c.note) words.createDiv({ cls: "th-cheer-note", text: c.note });
  if (!still) {
    card.animate([{ transform: "translate(-50%, 24px) scale(0.85)", opacity: 0 }, { transform: "translate(-50%, -4px) scale(1.03)", opacity: 1, offset: 0.6 }, { transform: "translate(-50%, 0) scale(1)", opacity: 1 }], { duration: 420, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    fill.animate([{ strokeDashoffset: ROUND * (1 - c.from) }, { strokeDashoffset: ROUND * (1 - c.to) }], { duration: 900, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    tick.animate([{ strokeDashoffset: 40 }, { strokeDashoffset: 0 }], { duration: 380, delay: 180, easing: "ease-out", fill: "backwards" });
    burst(doc, at, c.big);
    if (c.big) win.setTimeout(() => burst(doc, card.getBoundingClientRect(), true), 260);
  }
  win.setTimeout(() => {
    if (still) card.remove();
    else card.animate([{ opacity: 1 }, { opacity: 0, transform: "translate(-50%, 12px)" }], { duration: 220, easing: "ease-in", fill: "forwards" }).addEventListener("finish", () => card.remove());
  }, c.big ? 4200 : 2600);
}
