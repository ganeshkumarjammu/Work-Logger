import { Platform, setIcon, type App } from "obsidian";

/** "top" is a line of its own at the top of the open note, below the tabs. "pill" floats at the bottom of the window. "bottom" is a strip under the notes. */
export const BANNER_PLACES = ["off", "top", "pill", "bottom"] as const;
export type BannerPlace = (typeof BANNER_PLACES)[number];
export const PHONE_PLACES = ["off", "top", "bottom"] as const satisfies readonly BannerPlace[];
export const PLACE_LABEL: Readonly<Record<BannerPlace, string>> = { off: "Off", top: "At the top of the note", pill: "Floating at the bottom", bottom: "Strip at the bottom" };
export const parsePlace = (v: unknown, fallback: BannerPlace): BannerPlace => BANNER_PLACES.find((p) => p === v) ?? fallback;
/** Kept with the saved place. Before 2, the place in use was saved as if you had chosen it: the strip first, then the floating bar. */
export const PLACE_VERSION = 2;
export function computerPlace(saved: { place: unknown; version: unknown; chosen: unknown }, fallback: BannerPlace): BannerPlace {
  if (saved.version === PLACE_VERSION) return parsePlace(saved.place, fallback);
  return saved.place === "off" || (saved.place === "bottom" && saved.chosen === true) ? saved.place : fallback;
}

/** Small or not, and where you put it. Kept on this device only, and the same for both plugins. */
interface Small {
  on: boolean;
  /** Left and top, in pixels. Null until you move it. */
  at: { x: number; y: number } | null;
}
export interface DeviceStore {
  loadLocalStorage?: (key: string) => unknown;
  saveLocalStorage?: (key: string, value: unknown) => void;
}
const SMALL_KEY = "vk-running-small";
/** Moving less than this is a click. */
const DRAG_PX = 5;

export interface BannerAction {
  key: string;
  label: string;
  icon: string;
  run: (at: HTMLElement) => void;
}

/** What's running, in words. `null` hides the banner. */
export interface BannerModel {
  /** The same as long as it's the same work: the bar is drawn again when it changes. */
  id: string;
  icon: string;
  /** Small line: what this belongs to. */
  context: string;
  main: string;
  /** Why you do it. */
  note: string;
  /** Ticks every second. */
  clock: string;
  /** "since 10:05, reminder 10:30" */
  times: string;
  paused: boolean;
  onOpen: () => void;
  onTimes: (at: HTMLElement) => void;
  actions: readonly BannerAction[];
}

/**
 * The running task on every screen. On a computer it sits at the top of the open note and follows you from note to note.
 * On a phone it floats, because Obsidian's phone layout has no room for a strip.
 */
export class Banner {
  private readonly el: HTMLElement;
  private key = "";
  private clock: HTMLElement | null = null;
  private times: HTMLElement | null = null;
  private model: BannerModel | null = null;
  private small: Small;
  private dragging = false;
  private place: BannerPlace = "off";

  constructor(private readonly app: App, name: string) {
    this.el = document.body.createDiv({ cls: "vk-banner", attr: { role: "region", "aria-label": name } });
    this.el.remove();
    this.small = this.read();
  }

  /** The app keeps this per vault and per device. Older versions have it too, only not in their types. */
  private get store(): DeviceStore {
    return this.app as unknown as DeviceStore;
  }

  private read(): Small {
    const raw = this.store.loadLocalStorage?.(SMALL_KEY);
    if (typeof raw !== "object" || raw === null) return { on: false, at: null };
    const { on, x, y } = raw as Record<string, unknown>;
    return { on: on === true, at: typeof x === "number" && typeof y === "number" ? { x, y } : null };
  }

  private keep(small: Small): void {
    this.small = small;
    this.store.saveLocalStorage?.(SMALL_KEY, { on: small.on, ...(small.at ?? {}) });
  }

  private setSmall(on: boolean): void {
    this.keep({ ...this.small, on });
    if (this.model) this.render(this.model, this.place);
    this.el.querySelector<HTMLElement>(on ? ".vk-banner-dot" : ".vk-banner-small")?.focus();
  }

  render(model: BannerModel | null, place: BannerPlace): void {
    this.model = model;
    this.place = place;
    if (model === null || place === "off") {
      this.remove();
      return;
    }
    const small = this.small.on;
    const note = place === "top" && !small ? this.openNote() : null;
    const host = note ?? (place === "bottom" && !small ? this.host() : document.body);
    if (this.el.parentElement !== host) {
      this.remove();
      host.insertBefore(this.el, note?.querySelector(":scope > .view-content") ?? null);
    }
    this.el.toggleClass("is-note", note !== null);
    // Two notes side by side: icons only, so it stays one line.
    this.el.toggleClass("is-narrow", note !== null && note.clientWidth < 680);
    this.el.toggleClass("is-pill", !small && place === "pill");
    this.el.toggleClass("is-top", !small && place === "top");
    this.el.toggleClass("is-bottom", !small && place === "bottom");
    this.el.toggleClass("is-small", small);
    this.el.toggleClass("is-paused", model.paused);
    if (host !== document.body && note === null) host.addClass("vk-banner-bottom");

    // Every second only the clock changes, so a tap or keyboard focus is never lost under your finger.
    const full = note !== null || place === "pill";
    const key = JSON.stringify([small, full, model.id, model.note, model.icon, model.context, model.main, model.paused, model.actions.map((a) => a.key)]);
    if (key !== this.key) {
      if (small) this.drawSmall(model, key);
      else this.draw(model, key, full);
    }
    if (small) this.putSmall();
    else this.el.removeAttribute("style");
    this.clock?.setText(model.clock);
    if (this.times && this.times.textContent !== model.times) this.times.setText(model.times);
  }

  remove(): void {
    const host = this.el.parentElement;
    this.el.remove();
    // The other plugin's strip may still need the room.
    if (host?.querySelector(":scope > .vk-banner")) return;
    host?.removeClass("vk-banner-bottom");
  }

  /** The note you're in, or were in last. Null on a phone, where the bar floats instead. */
  private openNote(): HTMLElement | null {
    if (Platform.isPhone) return null;
    return this.app.workspace.getMostRecentLeaf()?.view.containerEl ?? null;
  }

  private host(): HTMLElement {
    const root = (this.app.workspace.rootSplit as unknown as { containerEl?: unknown } | null)?.containerEl;
    return !Platform.isPhone && root instanceof HTMLElement ? root : document.body;
  }

  private draw(m: BannerModel, key: string, full: boolean): void {
    const had = document.activeElement instanceof HTMLElement && this.el.contains(document.activeElement) ? document.activeElement.dataset["key"] : undefined;
    this.key = key;
    this.el.empty();
    setIcon(this.el.createSpan({ cls: "vk-banner-icon", attr: { "aria-hidden": "true" } }), m.icon);
    const words = this.el.createEl("button", { cls: "vk-banner-words", attr: { type: "button", "data-key": "open" } });
    if (m.context) words.createSpan({ cls: "vk-banner-context", text: m.context });
    words.createSpan({ cls: "vk-banner-main", text: m.main });
    if (m.note && full) words.createSpan({ cls: "vk-banner-note", text: `Why: ${m.note}` });
    words.title = [m.context, m.main, m.note ? `Why: ${m.note}` : ""].filter((x) => x !== "").join("\n");
    words.setAttr("aria-label", `Open ${m.main}`);
    words.addEventListener("click", () => this.model?.onOpen());
    this.clock = this.el.createSpan({ cls: "vk-banner-clock", attr: { role: "timer", "aria-live": "off" } });
    const times = this.el.createEl("button", { cls: "vk-banner-times", attr: { type: "button", "data-key": "times", title: "Change the start time or the reminder" } });
    times.addEventListener("click", () => this.model?.onTimes(times));
    this.times = times;
    const row = this.el.createDiv({ cls: "vk-banner-actions" });
    for (const a of m.actions) {
      const b = row.createEl("button", { cls: `vk-banner-${a.key}`, attr: { type: "button", "aria-label": a.label, title: a.label, "data-key": a.key } });
      setIcon(b.createSpan({ attr: { "aria-hidden": "true" } }), a.icon);
      b.createSpan({ cls: "vk-banner-label", text: a.label });
      b.addEventListener("click", () => this.model?.actions.find((x) => x.key === a.key)?.run(b));
    }
    const shrink = this.el.createEl("button", { cls: "vk-banner-small", attr: { type: "button", "aria-label": "Make it a small timer you can move", title: "Make it a small timer you can move", "data-key": "small" } });
    setIcon(shrink, "minimize-2");
    shrink.addEventListener("click", () => this.setSmall(true));
    if (had) this.el.querySelector<HTMLElement>(`[data-key="${had}"]`)?.focus();
  }

  /** Only the clock. Drag it anywhere, or move it with the arrow keys; a click brings the whole bar back. */
  private drawSmall(m: BannerModel, key: string): void {
    const had = this.el.contains(document.activeElement);
    this.key = key;
    this.el.empty();
    this.times = null;
    const dot = this.el.createEl("button", { cls: "vk-banner-dot", attr: { type: "button", "aria-label": `${m.paused ? "Paused" : "Running"}: ${m.main}. Click for the whole bar, arrow keys to move`, title: `${m.main}\nClick to open, drag to move` } });
    setIcon(dot.createSpan({ cls: "vk-banner-icon", attr: { "aria-hidden": "true" } }), m.icon);
    this.clock = dot.createSpan({ cls: "vk-banner-clock", attr: { role: "timer", "aria-live": "off" } });

    let from: { px: number; py: number; x: number; y: number } | null = null;
    let moved = false;
    dot.addEventListener("pointerdown", (e: PointerEvent) => {
      if (e.button !== 0) return;
      const box = this.el.getBoundingClientRect();
      from = { px: e.clientX, py: e.clientY, x: box.left, y: box.top };
      moved = false;
      dot.setPointerCapture(e.pointerId);
    });
    dot.addEventListener("pointermove", (e: PointerEvent) => {
      if (!from) return;
      const dx = e.clientX - from.px;
      const dy = e.clientY - from.py;
      if (!moved && Math.hypot(dx, dy) < DRAG_PX) return;
      moved = true;
      this.dragging = true;
      this.moveTo(from.x + dx, from.y + dy);
    });
    const drop = (): void => {
      from = null;
      if (!this.dragging) return;
      this.dragging = false;
      this.keepPlace();
    };
    dot.addEventListener("pointerup", drop);
    dot.addEventListener("pointercancel", drop);
    dot.addEventListener("click", () => {
      // Letting go after a drag also counts as a click for the browser.
      if (moved) moved = false;
      else this.setSmall(false);
    });
    dot.addEventListener("keydown", (e: KeyboardEvent) => {
      const step = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key];
      if (!step) return;
      e.preventDefault();
      moved = false;
      const box = this.el.getBoundingClientRect();
      this.moveTo(box.left + (step[0] ?? 0), box.top + (step[1] ?? 0));
      this.keepPlace();
    });
    if (had) dot.focus();
  }

  private keepPlace(): void {
    const box = this.el.getBoundingClientRect();
    this.keep({ ...this.small, at: { x: Math.round(box.left), y: Math.round(box.top) } });
  }

  /** Never outside the window, also after it got smaller. */
  private moveTo(x: number, y: number): void {
    const { innerWidth, innerHeight } = window;
    const left = Math.max(4, Math.min(x, innerWidth - this.el.offsetWidth - 4));
    const top = Math.max(4, Math.min(y, innerHeight - this.el.offsetHeight - 4));
    this.el.setCssStyles({ left: `${left}px`, top: `${top}px`, right: "auto", bottom: "auto" });
  }

  private putSmall(): void {
    if (this.dragging) return;
    // Until you move it: top centre, below the tabs.
    const at = this.small.at ?? { x: (window.innerWidth - this.el.offsetWidth) / 2, y: Platform.isPhone ? 96 : 84 };
    this.moveTo(at.x, at.y);
  }
}
