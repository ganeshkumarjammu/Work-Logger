/** The reward for finishing something: a flower opens and petals drift down. Drawn here, nothing is loaded. */

export interface Cheer {
  /** The big words: "3 of 10 done". */
  head: string;
  /** What you just did. */
  what: string;
  /** Why it mattered, or your run of days. */
  note: string;
  /** 0 to 1: how much of the flower was open, and how much is open now. */
  from: number;
  to: number;
  big: boolean;
}

const PETALS = 10;
const OPEN = "cubic-bezier(0.34, 1.56, 0.64, 1)";
const SETTLE = "cubic-bezier(0.16, 1, 0.3, 1)";
const TINTS = ["rose", "soft", "rose", "gold", "soft", "leaf"] as const;

/** Open petals for a share of the work. Only everything done gives the full flower; anything done gives at least one. */
export function petalsFor(share: number): number {
  if (share >= 1) return PETALS;
  return share <= 0 ? 0 : Math.min(PETALS - 1, Math.max(1, Math.round(share * PETALS)));
}

const isStill = (win: Window): boolean => win.matchMedia("(prefers-reduced-motion: reduce)").matches;
const between = (a: number, b: number): number => a + Math.random() * (b - a);

/** `count` petals around a gold middle. The first `open` are coloured; those from `had` on open now, one after another. */
function flower(parent: HTMLElement, count: number, had: number, open: number, still: boolean): void {
  const svg = parent.createSvg("svg", { cls: "vk-flower", attr: { viewBox: "0 0 100 100" } });
  const w = count > 6 ? 17 : 27;
  const shape = `M50 50C${50 - w} 40 ${52 - w} 16 50 4C${48 + w} 16 ${50 + w} 40 50 50Z`;
  // The empty ones lie underneath, so an open petal is never cut by a closed one.
  for (let i = open; i < count; i++) svg.createSvg("path", { cls: "vk-petal-shut", attr: { d: shape, transform: `rotate(${(i * 360) / count} 50 50)` } });
  for (let i = 0; i < open; i++) {
    const petal = svg.createSvg("g", { attr: { transform: `rotate(${(i * 360) / count} 50 50)` } }).createSvg("g", { cls: "vk-petal" });
    petal.createSvg("path", { attr: { d: shape } });
    petal.createSvg("path", { cls: "is-light", attr: { d: "M50 46C44 36 45 22 50 13C55 22 56 36 50 46Z" } });
    if (still || i < had) continue;
    petal.animate([{ transform: "scale(0)" }, { transform: "scale(1)" }], { duration: 520, delay: 160 + (i - had) * 60, easing: OPEN, fill: "backwards" });
  }
  const middle = svg.createSvg("g", { cls: "vk-flower-middle" });
  middle.createSvg("circle", { attr: { cx: 50, cy: 50, r: count > 6 ? 17 : 14 } });
  const tick = middle.createSvg("path", { attr: { d: "M42 51l6 6 11-13" } });
  if (still) return;
  middle.animate([{ transform: "scale(0.3)" }, { transform: "scale(1)" }], { duration: 420, easing: OPEN });
  tick.animate([{ strokeDashoffset: 28 }, { strokeDashoffset: 0 }], { duration: 320, delay: 200, easing: "ease-out", fill: "backwards" });
}

/** One petal on the air: `path` gives its way, and it turns over as it goes. */
function drift(layer: HTMLElement, i: number, path: readonly (readonly [number, number])[], duration: number, delay: number): void {
  const p = layer.createSpan({ cls: `vk-drift is-${TINTS[i % TINTS.length] ?? "rose"}` });
  const size = between(0.75, 1.3);
  const turn = between(0, 360);
  const side = Math.random() < 0.5 ? -1 : 1;
  p.animate(path.map(([x, y], n) => ({
    transform: `translate(${Math.round(x)}px, ${Math.round(y)}px) rotate(${Math.round(turn + side * n * 55)}deg) rotateX(${n * 70}deg) scale(${n === 0 ? 0.3 : size})`,
    opacity: n === path.length - 1 ? 0 : 1,
    easing: n === 0 ? SETTLE : "ease-in-out",
  })), { duration, delay, fill: "both" });
}

/** Petals lift off from a point, then sway down. */
function lift(layer: HTMLElement, x: number, y: number, count: number, reach: number): void {
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI * ((i + Math.random()) / count);
    const far = reach * between(0.45, 1);
    const [px, py] = [x + Math.cos(angle) * far, y + Math.sin(angle) * far * 0.8];
    const sway = between(10, 26) * (i % 2 === 0 ? 1 : -1);
    const fall = reach * between(0.35, 0.6);
    drift(layer, i, [[x, y], [px, py], [px + sway, py + fall], [px - sway, py + fall * 2], [px + sway * 0.5, py + fall * 3]], between(2000, 2800), between(0, 120));
  }
}

/** Petals fall over the whole window: the day's list, or a project, is done. */
function shower(layer: HTMLElement, wide: number, high: number): void {
  const count = Math.round(Math.min(44, Math.max(20, wide / 26)));
  for (let i = 0; i < count; i++) {
    const x = ((i + Math.random()) / count) * wide;
    const sway = between(20, 60) * (i % 2 === 0 ? 1 : -1);
    const end = high * between(0.6, 1);
    drift(layer, i, [0, 1, 2, 3, 4].map((n) => [x + (n % 2 === 0 ? 0 : sway), -30 + (end * n) / 4] as const), between(2800, 4000), between(0, 700));
  }
}

function air(doc: Document, forMs: number): HTMLElement {
  const layer = doc.body.createDiv({ cls: "vk-air", attr: { "aria-hidden": "true" } });
  doc.defaultView?.setTimeout(() => layer.remove(), forMs);
  return layer;
}

/** A small win, such as a step: one blossom on the tick itself. No card, so nothing is in the way of the next one. */
export function blossom(doc: Document, at: DOMRect): void {
  const win = doc.defaultView;
  if (!win) return;
  win.navigator.vibrate?.(15);
  const still = isStill(win);
  const layer = air(doc, still ? 900 : 2900);
  const [x, y] = [at.left + at.width / 2, at.top + at.height / 2];
  const el = layer.createDiv({ cls: "vk-blossom" });
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  flower(el, 6, 0, 6, still);
  if (still) return;
  el.animate([{ transform: "translate(-50%, -50%) rotate(-40deg)", opacity: 1, easing: SETTLE }, { transform: "translate(-50%, -50%) rotate(0)", opacity: 1, offset: 0.72, easing: "ease-in" }, { transform: "translate(-50%, -80%) scale(0.8)", opacity: 0 }], { duration: 1500, fill: "forwards" });
  lift(layer, x, y, 6, 60);
}

let current: HTMLElement | null = null;

/** A card with a flower that shows how far you got, and petals from the tick. It never takes a click and leaves by itself. The words must also be said elsewhere for screen readers. */
export function cheer(doc: Document, at: DOMRect | null, c: Cheer): void {
  const win = doc.defaultView;
  if (!win) return;
  current?.remove();
  const still = isStill(win);
  const card = doc.body.createDiv({ cls: `vk-cheer${c.big ? " is-big" : ""}`, attr: { "aria-hidden": "true" } });
  current = card;
  const open = petalsFor(c.to);
  // However long the list is, what you just did always opens a petal.
  flower(card.createDiv({ cls: "vk-cheer-flower" }), PETALS, Math.max(0, Math.min(petalsFor(c.from), open - 1)), open, still);
  const words = card.createDiv({ cls: "vk-cheer-words" });
  words.createDiv({ cls: "vk-cheer-head", text: c.head });
  words.createDiv({ cls: "vk-cheer-what", text: c.what });
  if (c.note) words.createDiv({ cls: "vk-cheer-note", text: c.note });
  // A light tap on phones that can.
  win.navigator.vibrate?.(c.big ? [20, 60, 20] : 15);
  if (!still) {
    card.animate([{ transform: "translate(-50%, 20px) scale(0.92)", opacity: 0 }, { transform: "translate(-50%, 0) scale(1)", opacity: 1 }], { duration: 420, easing: SETTLE });
    const layer = air(doc, 5000);
    const from = at ?? card.getBoundingClientRect();
    lift(layer, from.left + from.width / 2, from.top + from.height / 2, c.big ? 18 : 14, c.big ? 170 : 120);
    if (c.big) shower(layer, win.innerWidth, win.innerHeight);
  }
  win.setTimeout(() => {
    if (still) card.remove();
    else card.animate([{ opacity: 1 }, { opacity: 0, transform: "translate(-50%, 12px)" }], { duration: 220, easing: "ease-in", fill: "forwards" }).addEventListener("finish", () => card.remove());
  }, c.big ? 4200 : 2800);
}
