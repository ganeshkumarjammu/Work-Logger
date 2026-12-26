import { Modal, Notice, Platform, type App } from "obsidian";
import { clockOf, duration, ticking } from "../../shared/clock";
import type { DeviceStore } from "../../shared/banner";
import type YuktiPlugin from "./main";
import { nameOf } from "./diary";
import { StopModal } from "./focus-modals";
import { parseRun } from "./settings";

/**
 * The running timer stays on the device that started it. In the settings file it would be synced,
 * and a timer stopped on the phone would go on running on the computer.
 */
const RUN_KEY = "task-hub-running"; // The old name, so nothing saved is lost.

/** Yukti's one focus icon. No other plugin of yours uses it, so it always means Yukti. */
export const FOCUS_ICON = "crosshair";

export interface FocusRun {
  title: string;
  /** The note the task lives in. null for a routine. */
  path: string | null;
  /** The step, or your own words for it. "" = the task as a whole. */
  what: string;
  project: string | null;
  /** The routine or practice being timed; null when it's a task. */
  practice: string | null;
  /** Purpose: what you're doing this for. */
  why: string;
  /** Commitment: what will be true when this run ends. */
  intention: string;
  /** Inversion: what is most likely to pull you away. */
  threat: string;
  /** When this stretch began. A pause or a new step begins a new stretch. */
  startedAt: number;
  /** Minutes already saved in earlier stretches of this run. */
  banked: number;
  /** Minutes between reminders. 0 = no limit, no reminders. */
  remind: number;
  nextCheckAt: number | null;
  /** Set while paused. Nothing is counted then. */
  pausedAt: number | null;
  streak: number;
  points: number;
}

/** Answering a check-in later than this means the time since then is a guess, so it asks. */
export const LATE_MS = 5 * 60_000;

export const runLabel = (r: FocusRun): string => nameOf(r.title, r.what);

/** Time on the clock: finished stretches, plus this one unless it's paused. */
export const elapsedMs = (r: FocusRun): number => r.banked * 60_000 + (r.pausedAt === null ? Math.max(0, Date.now() - r.startedAt) : 0);

export const formatClock = ticking;

type CheckAnswer = "focused" | "drifted" | "stop";

const PRAISE: readonly string[] = [
  "Focused. +10",
  "Two in a row. Keep the thread. +10",
  "Three straight. This is deep work. +10",
  "Four check-ins focused. Outstanding. +10",
];

/** Asks "Still on X?" Each check-in is either focused (reward) or drifted (streak resets, refocus). */
class CheckInModal extends Modal {
  private answered = false;

  constructor(app: App, private readonly run: FocusRun, private readonly onAnswer: (a: CheckAnswer) => void) {
    super(app);
  }

  override onOpen(): void {
    this.modalEl.addClass("th-checkin");
    this.titleEl.setText("Focus check-in");
    const { contentEl, run } = this;
    const box = contentEl.createDiv({ cls: "vk-box" });
    box.createEl("p", { cls: "th-checkin-q", text: run.remind > 0 ? `For the last ${run.remind} minutes, were you working on:` : "Were you working on:" });
    box.createEl("p", { cls: "th-checkin-task", text: runLabel(run) });
    if (run.why) box.createEl("p", { cls: "th-checkin-why", text: `Purpose: ${run.why}` });
    if (run.intention) box.createEl("p", { cls: "th-checkin-note", text: `You committed: ${run.intention}` });
    if (run.threat) box.createEl("p", { cls: "th-checkin-note", text: `Keep away: ${run.threat}` });
    if (run.streak > 0) box.createEl("p", { cls: "th-checkin-stake", text: `🔥 Your ${run.streak}-check-in streak is at stake. Answer honestly.` });
    const row = contentEl.createDiv({ cls: "th-checkin-actions" });
    const answer = (a: CheckAnswer): void => {
      this.answered = true;
      this.close();
      this.onAnswer(a);
    };
    const yes = row.createEl("button", { cls: "mod-cta", text: "Yes, focused" });
    yes.addEventListener("click", () => answer("focused"));
    row.createEl("button", { text: "I drifted" }).addEventListener("click", () => answer("drifted"));
    row.createEl("button", { cls: "mod-warning", text: "Stop focus" }).addEventListener("click", () => answer("stop"));
    window.setTimeout(() => yes.focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
    // Dismissed without answering (Esc / click outside) counts as drifted: an honest default.
    if (!this.answered) this.onAnswer("drifted");
  }
}

export type NewRun = Pick<FocusRun, "title" | "path" | "what" | "project" | "practice" | "why" | "intention" | "threat" | "remind"> & {
  startedAt?: number;
  /** A planned end: the first reminder comes then. */
  endsAt?: number | null;
};

export interface StopOptions {
  /** false when the caller writes the minutes itself, in the same edit as a status change. */
  log?: boolean;
  startedAt?: number;
  /** The real end, when you said so. */
  endedAt?: number | null;
  what?: string;
  got?: string;
}

/** One focus run at a time. Points and best streak persist in settings. */
export class FocusTimer {
  run: FocusRun | null = null;
  private tick: number | null = null;
  private modalOpen = false;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly plugin: YuktiPlugin) {}

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  private startTicking(): void {
    if (this.tick === null) {
      this.tick = window.setInterval(() => this.onTick(), 1000);
      this.plugin.registerInterval(this.tick);
    }
  }

  /** Stops ticking but keeps the saved run, so it resumes next launch. */
  suspend(): void {
    if (this.tick !== null) {
      window.clearInterval(this.tick);
      this.tick = null;
    }
  }

  /** Saves the run so a phone killing Obsidian in the background doesn't lose it. */
  private set(run: FocusRun | null): void {
    this.run = run;
    (this.plugin.app as DeviceStore).saveLocalStorage?.(RUN_KEY, run);
    this.emit();
  }

  /** Picks up a run saved before Obsidian was closed. An overdue check-in is asked on the next tick. */
  restore(): void {
    const saved = parseRun((this.plugin.app as DeviceStore).loadLocalStorage?.(RUN_KEY));
    if (!saved || this.run) return;
    this.run = saved;
    this.startTicking();
    new Notice(saved.pausedAt === null ? `Focus resumed: ${runLabel(saved)}` : `Focus is still paused: ${runLabel(saved)}`);
    // Half a day with no reminder set: surely forgotten, so ask.
    if (saved.pausedAt === null && saved.nextCheckAt === null && Date.now() - saved.startedAt > 12 * 3_600_000) this.plugin.openStop();
    this.emit();
  }

  start(n: NewRun): void {
    const now = Date.now();
    const { startedAt = now, endsAt = null, ...rest } = n;
    const run: FocusRun = { ...rest, startedAt, banked: 0, nextCheckAt: endsAt ?? (n.remind > 0 ? now + n.remind * 60_000 : null), pausedAt: null, streak: 0, points: 0 };
    this.set(run);
    this.startTicking();
    this.plugin.record.begin(run);
    new Notice(`Focus started: ${runLabel(run)}${run.nextCheckAt === null ? "" : `. Reminder at ${clockOf(run.nextCheckAt)}`}.`);
  }

  /** Saves the stretch up to now. The clock stands still until you resume. */
  pause(): void {
    const r = this.run;
    if (!r || r.pausedAt !== null) return;
    const now = Date.now();
    const mins = this.saveStretch(r, this.fairEnd(r, now), true, "");
    this.set({ ...r, banked: r.banked + mins, pausedAt: now });
    new Notice(`Paused: ${runLabel(r)}`);
  }

  resume(): void {
    const r = this.run;
    if (!r || r.pausedAt === null) return;
    const now = Date.now();
    const next: FocusRun = { ...r, startedAt: now, pausedAt: null, nextCheckAt: r.nextCheckAt === null ? null : now + Math.max(60_000, r.nextCheckAt - r.pausedAt) };
    this.set(next);
    this.plugin.record.begin(next);
  }

  /** From now on you're doing another part of the same task. The time so far stays with the old part. */
  changeStep(what: string): void {
    const r = this.run;
    if (!r || r.what === what) return;
    if (r.pausedAt !== null) {
      this.set({ ...r, what });
      return;
    }
    const now = Date.now();
    const mins = this.saveStretch(r, now, true, "");
    const next: FocusRun = { ...r, what, startedAt: now, banked: r.banked + mins };
    this.set(next);
    this.plugin.record.begin(next);
  }

  /** Puts right what's written about the stretch that's running. */
  correct(to: { startedAt: number; what: string; remind: number }): void {
    const r = this.run;
    if (!r) return;
    const next: FocusRun = { ...r, ...to, nextCheckAt: to.remind === r.remind ? r.nextCheckAt : to.remind > 0 ? Date.now() + to.remind * 60_000 : null };
    this.set(next);
    if (r.pausedAt === null) this.plugin.record.amend(r, next);
  }

  /** Time after an unanswered check-in isn't counted: you may have walked away. */
  private fairEnd(r: FocusRun, now: number): number {
    return r.nextCheckAt === null || now - r.nextCheckAt <= LATE_MS ? now : Math.max(r.startedAt, r.nextCheckAt);
  }

  private saveStretch(r: FocusRun, end: number, log: boolean, got: string): number {
    const mins = Math.max(0, Math.round((end - r.startedAt) / 60_000));
    this.plugin.saveStretch(r, end, mins, log, got);
    return mins;
  }

  /** Ends the run. Returns the minutes of this last stretch. */
  stop(o: StopOptions = {}): number {
    const r = this.run;
    if (!r) return 0;
    const now = Date.now();
    let mins = 0;
    let cut = 0;
    if (r.pausedAt === null) {
      const fixed: FocusRun = { ...r, startedAt: o.startedAt ?? r.startedAt, what: o.what ?? r.what };
      if (fixed.startedAt !== r.startedAt || fixed.what !== r.what) this.plugin.record.amend(r, fixed);
      const end = o.endedAt ?? this.fairEnd(r, now);
      if (o.endedAt === undefined || o.endedAt === null) cut = now - end;
      mins = this.saveStretch(fixed, end, o.log !== false, o.got ?? "");
    }
    const total = r.banked + mins;
    this.suspend();
    this.set(null);
    const lost = cut > LATE_MS ? ` The ${duration(Math.round(cut / 60_000))} after the missed check-in aren't counted. Wrong? Yukti → ⋯ → Time spent.` : "";
    new Notice(total > 0 ? `${duration(total)} on ${r.title}.${lost}` : `Stopped: ${r.title}. Less than a minute, so nothing was saved.`, lost ? 12000 : 6000);
    return mins;
  }

  private onTick(): void {
    const r = this.run;
    if (!r) return;
    if (!this.modalOpen && r.pausedAt === null && r.nextCheckAt !== null && Date.now() >= r.nextCheckAt) this.askCheckIn(r);
    this.emit();
  }

  private askCheckIn(r: FocusRun): void {
    this.modalOpen = true;
    // Phones: a buzz, since the check-in may appear when you come back to Obsidian.
    if (Platform.isMobile && typeof navigator.vibrate === "function") navigator.vibrate([200, 100, 200]);
    // No task name in it: notifications show on shared and locked screens.
    // A system notification reaches you even if Obsidian is behind another window (desktop only).
    if (!Platform.isMobile && typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification("Focus check-in", { body: "Still on your task?", silent: false });
    } else if (!Platform.isMobile && typeof Notification !== "undefined" && Notification.permission === "default") {
      void Notification.requestPermission();
    }
    new CheckInModal(this.plugin.app, r, (a) => {
      void this.answer(a).finally(() => {
        this.modalOpen = false;
      });
    }).open();
  }

  private async answer(a: CheckAnswer): Promise<void> {
    const asked = this.run;
    if (!asked) return;
    const late = asked.nextCheckAt !== null && Date.now() - asked.nextCheckAt > LATE_MS;
    if (a === "stop" || late) {
      // You forgot to stop, or you were away from the screen but working. Only you know which.
      const goOn = await new Promise<boolean>((resolve) => new StopModal(this.plugin, asked, { late: late && a !== "stop", onDone: resolve }).open());
      if (!goOn || this.run?.startedAt !== asked.startedAt) return;
    }
    const r = this.run;
    if (!r) return;
    const s = this.plugin.settings;
    const nextCheckAt = r.remind > 0 ? Date.now() + r.remind * 60_000 : null;
    if (a === "focused") {
      const streak = r.streak + 1;
      const record = streak > s.bestStreak;
      this.plugin.settings = { ...s, focusPoints: s.focusPoints + 10, bestStreak: Math.max(s.bestStreak, streak), focusedCheckIns: s.focusedCheckIns + 1 };
      void this.plugin.saveStats();
      this.set({ ...r, streak, points: r.points + 10, nextCheckAt });
      new Notice(`🔥 ${PRAISE[Math.min(streak, PRAISE.length) - 1] ?? "+10"}${record ? ` · New best streak: ${streak}!` : ""}`, 5000);
    } else if (a === "drifted") {
      this.plugin.settings = { ...s, driftedCheckIns: s.driftedCheckIns + 1 };
      void this.plugin.saveStats();
      this.set({ ...r, streak: 0, nextCheckAt });
      new Notice(`Drift noticed. That's the skill. Back to: ${runLabel(r)}${r.why ? `, for: ${r.why}` : ""}`, 6000);
    } else this.set({ ...r, nextCheckAt });
  }
}
