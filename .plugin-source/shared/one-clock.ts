import { Modal, type App } from "obsidian";
import type { Clock } from "./api";

type Choice<T extends string> = { value: T; label: string; cta?: boolean };

/** One question, a few buttons. Closing it counts as the last one. */
class AskModal<T extends string> extends Modal {
  private answer: T | null = null;

  constructor(app: App, private readonly o: { title: string; text: string; choices: readonly [...Choice<T>[], Choice<T>]; onAnswer: (v: T) => void }) {
    super(app);
  }

  override onOpen(): void {
    const { title, text, choices } = this.o;
    this.titleEl.setText(title);
    const box = this.contentEl.createDiv({ cls: "vk-form" });
    box.createDiv({ cls: "vk-box" }).createEl("p", { text });
    const row = box.createDiv({ cls: "vk-actions" });
    let main: HTMLButtonElement | null = null;
    for (const c of [...choices].reverse()) {
      const b = row.createEl("button", { text: c.label, cls: c.cta ? "mod-cta" : "", attr: { type: "button" } });
      if (c.cta) main = b;
      b.addEventListener("click", () => {
        this.answer = c.value;
        this.close();
      });
    }
    window.setTimeout(() => main?.focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
    const last = this.o.choices[this.o.choices.length - 1];
    const v = this.answer ?? last?.value;
    if (v !== undefined) this.o.onAnswer(v);
  }
}

/** Keeps one timer running at a time, so the same minute is never counted twice. */
export class OneClock {
  /** We paused the other one, so we offer to bring it back. */
  private owed: Clock | null = null;

  constructor(private readonly app: App, private readonly others: () => readonly (Clock | null)[], private readonly on: () => boolean) {}

  /** Before starting: is the way free? false = you chose to leave the other timer running. */
  async clear(starting: string): Promise<boolean> {
    const busy = this.on() ? this.others().map((clock) => ({ clock, run: clock?.running() ?? null })).find((x) => x.run !== null && !x.run.paused) : undefined;
    const other = busy?.clock;
    const run = busy?.run;
    if (!other || !run) return true;
    const v = await new Promise<"pause" | "stop" | "cancel">((resolve) => {
      new AskModal(this.app, {
        title: "Another timer is running",
        text: `Pause “${run.label}” and start “${starting}”?`,
        choices: [{ value: "pause", label: "Pause it", cta: true }, { value: "stop", label: "Stop it" }, { value: "cancel", label: "Cancel" }],
        onAnswer: resolve,
      }).open();
    });
    if (v === "cancel") return false;
    if (v === "pause") await other.pause();
    else await other.stop();
    this.owed = v === "pause" ? other : null;
    return true;
  }

  /** After stopping: go back to what was interrupted? */
  offer(idle: () => boolean): void {
    if (this.owed === null) return;
    window.setTimeout(() => {
      const other = this.owed;
      if (other === null || !idle()) return;
      this.owed = null;
      const run = other.running();
      if (!run?.paused) return;
      new AskModal(this.app, {
        title: "Go back to it?",
        text: `“${run.label}” is paused.`,
        choices: [{ value: "yes", label: "Resume", cta: true }, { value: "no", label: "Not now" }],
        onAnswer: (v) => {
          if (v === "yes") void other.resume();
        },
      }).open();
    }, 300);
  }
}
