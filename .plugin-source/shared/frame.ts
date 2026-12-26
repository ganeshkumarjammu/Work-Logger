import { Setting, type Plugin } from "obsidian";
import { choices } from "./time-field";

/** The colours of Task Hub and Day Logger that you choose. The colours themselves are in shared.css. */
export const FRAMES = ["honey", "sage", "rose", "navy", "clay", "grey", "theme"] as const;
export type Frame = (typeof FRAMES)[number];
const FRAME_LABEL: Record<Frame, string> = { sage: "Sage green", honey: "Warm honey", rose: "Rose", navy: "Navy", clay: "Clay", grey: "Grey", theme: "Same as my theme" };
export const parseFrame = (v: unknown): Frame => FRAMES.find((f) => f === v) ?? "honey";

export const BARS = ["honey", "coral", "pink", "blue", "green", "theme"] as const;
export type Bar = (typeof BARS)[number];
const BAR_LABEL: Record<Bar, string> = { honey: "Bright honey", coral: "Coral", pink: "Pink", blue: "Blue", green: "Green", theme: "Same as my theme" };
export const parseBar = (v: unknown): Bar => BARS.find((b) => b === v) ?? "honey";

export interface Colours {
  /** Around the windows. */
  frame: Frame;
  /** The running bar and the running task. */
  bar: Bar;
}

/** Windows open in the main window or in a popped-out one, so each page is told. */
export class ColourKeeper {
  private readonly pages = new Set<Document>([document]);

  constructor(plugin: Plugin, private readonly now: () => Colours | null) {
    plugin.registerEvent(plugin.app.workspace.on("window-open", (w) => {
      this.pages.add(w.doc);
      this.show();
    }));
    plugin.registerEvent(plugin.app.workspace.on("window-close", (w) => void this.pages.delete(w.doc)));
  }

  /** null = the other plugin decides. */
  show(): void {
    const c = this.now();
    if (c === null) return;
    for (const d of this.pages) {
      d.body.dataset["vkFrame"] = c.frame;
      d.body.dataset["vkBar"] = c.bar;
    }
  }
}

function swatches<T extends string>(to: HTMLElement, o: { name: string; desc: string; key: "data-vk-frame" | "data-vk-bar"; options: readonly T[]; labels: Record<T, string>; value: T; set: (v: T) => void }): void {
  const row = new Setting(to).setName(o.name).setDesc(o.desc);
  row.settingEl.addClass("vk-swatches");
  const box = row.controlEl.createDiv({ cls: "vk-form" });
  choices(box, { label: o.name, options: o.options.map((v) => ({ value: v, label: o.labels[v] })), value: o.value, onChange: o.set });
  box.querySelectorAll<HTMLElement>(".vk-choices-row label").forEach((l, i) => l.prepend(createSpan({ cls: "vk-swatch", attr: { "aria-hidden": "true", [o.key]: o.options[i] ?? "" } })));
}

export function colourSettings(to: HTMLElement, now: Colours, set: (patch: Partial<Colours>) => void): void {
  swatches(to, { name: "Running bar", desc: "The task or activity the timer is on. Paused is always grey.", key: "data-vk-bar", options: BARS, labels: BAR_LABEL, value: now.bar, set: (bar) => set({ bar }) });
  swatches(to, { name: "Windows", desc: "The frame around every window. Each colour has a light and a dark version.", key: "data-vk-frame", options: FRAMES, labels: FRAME_LABEL, value: now.frame, set: (frame) => set({ frame }) });
}
