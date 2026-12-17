import { Modal, type App } from "obsidian";

/** How a focus check-in was answered. */
export type FocusAnswer = "held" | "drifted" | "park" | "skip";

/** Today's check-ins. Kept on this device only (plugin data), like the last-log undo. */
export interface FocusTally {
  date: string;
  held: number;
  drifted: number;
  /** Focused answers in a row; a drift resets it. */
  run: number;
  /** Longest run ever. */
  best: number;
}

export const CHECK_IN_CHOICES = [0, 10, 15, 20, 25, 30, 45, 60] as const;

const PRAISE = [
  "Focus held.",
  "Still on it. Nice.",
  "Locked in.",
  "That's deep work.",
  "Steady. Keep going.",
  "Your future self thanks you.",
] as const;

const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)] as T;

/** Applies one answer to the tally (a new day starts a fresh count; the run and best carry over). */
export function tallyFocus(prev: FocusTally | null, today: string, answer: FocusAnswer): FocusTally {
  const base: FocusTally = prev && prev.date === today ? { ...prev } : { date: today, held: 0, drifted: 0, run: prev?.run ?? 0, best: prev?.best ?? 0 };
  if (answer === "held") {
    base.held += 1;
    base.run += 1;
    base.best = Math.max(base.best, base.run);
  } else if (answer === "drifted" || answer === "park") {
    base.drifted += 1;
    base.run = 0;
  }
  return base;
}

/** The reward line shown after a check-in. */
export function focusMessage(t: FocusTally, answer: FocusAnswer, what: string): string {
  const today = `Today: 🎯 ${t.held} focused · 😵 ${t.drifted} drifted`;
  if (answer === "held") {
    const streak = t.run > 1 ? ` ${t.run} in a row${t.run === t.best ? " · your best yet! 🏆" : ` (best ${t.best})`}` : "";
    return `🎯 ${pick(PRAISE)}${streak}\n${today}`;
  }
  if (answer === "skip") return `⏭ Check-in skipped. Still timing: ${what}`;
  return `😵 Noticing is the skill, and you just did it.\nBack to: ${what}\n${today}`;
}

export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(sec)}` : `${two(m)}:${two(sec)}`;
}

/**
 * "What do you intend to get done?" before a session. Optional: Enter with nothing, Skip or Escape all go on
 * without one. A clear intention is what the focus check-ins and the end-of-session question measure against.
 */
export class IntentionModal extends Modal {
  private sent = false;

  constructor(app: App, private readonly task: string, private readonly onDone: (intent: string) => void) {
    super(app);
  }

  override onOpen(): void {
    this.modalEl.addClass("wos-intent");
    this.titleEl.setText("Set your intention");
    const form = this.contentEl.createEl("form", { cls: "wos-intent-form" });
    const label = form.createEl("label", { cls: "wos-intent-label", attr: { for: "wos-intent-input" } });
    label.createSpan({ text: "What will be true when you stop working on " });
    label.createEl("strong", { text: this.task });
    label.createSpan({ text: "?" });
    const input = form.createEl("input", {
      type: "text",
      attr: { id: "wos-intent-input", name: "intention", autocomplete: "off", placeholder: "e.g. First draft of the intro sent for review…", "aria-describedby": "wos-intent-hint", enterkeyhint: "done" },
    });
    form.createEl("p", { cls: "wos-intent-hint", text: "Optional. One small, finishable outcome works best.", attr: { id: "wos-intent-hint" } });
    const row = form.createDiv({ cls: "wos-focus-actions" });
    row.createEl("button", { type: "submit", text: "Set intention", cls: "mod-cta" });
    const skip = row.createEl("button", { type: "button", text: "Skip" });
    skip.addEventListener("click", () => this.send(""));
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      this.send(input.value.replace(/\s+/g, " ").trim());
    });
    window.setTimeout(() => input.focus(), 0);
  }

  private send(intent: string): void {
    this.sent = true;
    this.close();
    this.onDone(intent);
  }

  override onClose(): void {
    this.contentEl.empty();
    if (!this.sent) this.onDone("");
  }
}

/** "Still on it?" One tap. Escape or closing the box counts as skip. */
export class FocusCheckModal extends Modal {
  private answered = false;

  constructor(
    app: App,
    private readonly what: string,
    private readonly mins: number,
    private readonly onAnswer: (a: FocusAnswer) => void,
    private readonly intent = "",
  ) {
    super(app);
  }

  override onOpen(): void {
    this.modalEl.addClass("wos-focus-check");
    this.titleEl.setText("Focus check-in");
    const { contentEl } = this;
    contentEl.createEl("p", { cls: "wos-focus-q", text: "Are you still on:" });
    contentEl.createEl("p", { cls: "wos-focus-what", text: this.what });
    if (this.intent) contentEl.createEl("p", { cls: "wos-focus-intent", text: `🎯 Intention: ${this.intent}` });
    contentEl.createEl("p", { cls: "wos-focus-sub", text: `${this.mins} min since the timer started. Be honest: it only counts for you.` });
    const row = contentEl.createDiv({ cls: "wos-focus-actions" });
    const btn = (text: string, answer: FocusAnswer, cta = false) => {
      const b = row.createEl("button", { text, cls: cta ? "mod-cta" : "" });
      b.addEventListener("click", () => this.answer(answer));
      return b;
    };
    const yes = btn("🎯 Yes, focused", "held", true);
    btn("😵 I drifted", "drifted");
    btn("📥 Drifted: park the thought", "park");
    btn("Skip", "skip");
    window.setTimeout(() => yes.focus(), 0);
  }

  private answer(a: FocusAnswer): void {
    this.answered = true;
    this.close();
    this.onAnswer(a);
  }

  override onClose(): void {
    this.contentEl.empty();
    if (!this.answered) this.onAnswer("skip");
  }
}
