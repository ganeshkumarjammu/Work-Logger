import { Menu, Platform, setIcon } from "obsidian";
import type TaskHubPlugin from "./main";
import { dayLogger } from "../../shared/api";
import { Banner, type BannerAction, type BannerModel, type BannerPlace } from "../../shared/banner";
import { clockOf } from "../../shared/clock";
import { FOCUS_ICON, elapsedMs, formatClock, runLabel, type FocusRun } from "./focus";
import { openStepMenu } from "./focus-modals";
import { activeStep, currentTasks, type Task } from "./model";
import { TaskHubView, VIEW_TYPE } from "./view";

/** Text for one current task: "Write report › Draft intro" when a subtask is In progress too. */
export function currentLabel(task: Task): string {
  const step = activeStep(task.subtasks);
  return step ? `${task.title} › ${step.name}` : task.title;
}

/**
 * Status-bar item that always shows what you're working on (tasks set to In progress, `- [/]`).
 * Desktop only: Obsidian mobile hides the status bar, so the banner covers phones.
 */
export class NowBar {
  private readonly el: HTMLElement;

  constructor(private readonly plugin: TaskHubPlugin) {
    this.el = plugin.addStatusBarItem();
    this.el.addClass("th-nowbar", "mod-clickable");
    this.el.setAttr("role", "button");
    this.el.setAttr("tabindex", "0");
    plugin.registerDomEvent(this.el, "click", (e: MouseEvent) => this.activate(e));
    plugin.registerDomEvent(this.el, "keydown", (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      this.activate(null);
    });
    plugin.register(plugin.index.onChange(() => this.render()));
    plugin.register(plugin.focus.onChange(() => this.render()));
    this.render();
  }

  render(): void {
    const el = this.el;
    el.empty();
    const show = this.plugin.settings.showStatusBar && this.plugin.index.state.status === "ready";
    el.toggleClass("th-hidden", !show);
    if (!show) return;

    // While the timer runs, it names what's being timed, not whichever task is marked In progress.
    const run = this.plugin.focus.run;
    el.toggleClass("is-focusing", run !== null && run.pausedAt === null);
    if (run) {
      el.removeClass("is-idle");
      setIcon(el.createSpan({ cls: "th-nowbar-icon", attr: { "aria-hidden": "true" } }), run.pausedAt === null ? "play" : "pause");
      el.createSpan({ cls: "th-nowbar-text", text: runLabel(run) });
      el.createSpan({ cls: "th-nowbar-clock", text: formatClock(elapsedMs(run)) });
      if (run.streak > 0) el.createSpan({ cls: "th-nowbar-streak", text: `🔥${run.streak}` });
      el.setAttr("aria-label", `${run.pausedAt === null ? "Focusing on" : "Paused"}: ${runLabel(run)}. Open it`);
      return;
    }

    const tasks = currentTasks(this.plugin.index.tasks());
    const first = tasks[0];
    el.toggleClass("is-idle", !first);
    setIcon(el.createSpan({ cls: "th-nowbar-icon", attr: { "aria-hidden": "true" } }), first ? "play" : "circle-dashed");

    if (!first) {
      el.createSpan({ cls: "th-nowbar-text", text: "Nothing in progress" });
      el.setAttr("aria-label", "No task in progress. Open Task Hub");
      return;
    }
    const label = currentLabel(first);
    el.createSpan({ cls: "th-nowbar-text", text: label });
    if (tasks.length > 1) el.createSpan({ cls: "th-nowbar-more", text: `+${tasks.length - 1}` });
    el.setAttr(
      "aria-label",
      tasks.length > 1 ? `Working on ${tasks.length} tasks: ${tasks.map(currentLabel).join("; ")}. Choose one to open` : `Working on: ${label}. Open it`,
    );
  }

  /** One task → open it. Several → pick from a menu. None → open the board. */
  private activate(e: MouseEvent | null): void {
    const tasks = currentTasks(this.plugin.index.tasks());
    const first = tasks[0];
    const run = this.plugin.focus.run;
    if ((!first && !run) || run?.practice) {
      void this.plugin.activateView("today");
      return;
    }
    if (run || !first) {
      void this.plugin.goToCurrent();
      return;
    }
    if (tasks.length === 1) {
      void this.plugin.openTask(first, false);
      return;
    }
    const menu = new Menu();
    for (const t of tasks) menu.addItem((i) => i.setTitle(currentLabel(t)).setIcon("play").onClick(() => void this.plugin.openTask(t, false)));
    menu.addSeparator();
    menu.addItem((i) => i.setTitle("Open Task Hub").setIcon("kanban").onClick(() => void this.plugin.activateView()));
    if (e) menu.showAtMouseEvent(e);
    else {
      const r = this.el.getBoundingClientRect();
      menu.showAtPosition({ x: r.left, y: r.top });
    }
  }
}

/** The running focus on every screen, with Pause and Stop always one tap away. */
export class FocusBanner {
  private readonly banner: Banner;

  constructor(private readonly plugin: TaskHubPlugin) {
    this.banner = new Banner(plugin.app, "Focus running");
    plugin.register(() => this.banner.remove());
    plugin.register(plugin.focus.onChange(() => this.render()));
    plugin.registerEvent(plugin.app.workspace.on("layout-change", () => this.render()));
    plugin.registerEvent(plugin.app.workspace.on("active-leaf-change", () => this.render()));
    plugin.app.workspace.onLayoutReady(() => this.render());
  }

  place(): BannerPlace {
    const s = this.plugin.settings;
    return Platform.isPhone ? s.bannerPhone : s.bannerComputer;
  }

  render(): void {
    const { plugin } = this;
    const run = plugin.focus.run;
    // Paused while Day Logger's timer runs: its banner is the one that matters now.
    const aside = run !== null && run.pausedAt !== null && dayLogger(plugin.app)?.running()?.paused === false;
    const seen = plugin.app.workspace.getLeavesOfType(VIEW_TYPE).some((l) => l.view instanceof TaskHubView && l.view.showsNow());
    this.banner.render(run && !aside && !seen ? this.model(run) : null, this.place());
  }

  private model(run: FocusRun): BannerModel {
    const { plugin } = this;
    const paused = run.pausedAt !== null;
    const text = plugin.settings.bannerText;
    const above = [run.practice !== null ? "Routine" : run.project !== null && run.project !== run.title ? run.project : "", run.what ? run.title : ""].filter((s) => s !== "").join(" › ");
    const actions: BannerAction[] = [
      paused ? { key: "resume", label: "Resume", icon: "play", run: () => plugin.togglePause() } : { key: "pause", label: "Pause", icon: "pause", run: () => plugin.togglePause() },
      ...(run.practice === null ? [{ key: "step", label: "Step", icon: "list-tree", run: (at: HTMLElement) => openStepMenu(plugin, at) }] : []),
      { key: "stop", label: "Stop", icon: "square", run: () => plugin.openStop() },
    ];
    return {
      id: run.title,
      note: run.why,
      icon: paused ? "pause" : FOCUS_ICON,
      context: text === "full" ? above : "",
      main: text === "task" ? runLabel(run) : run.what || run.title,
      clock: formatClock(elapsedMs(run)),
      times: paused ? `paused at ${clockOf(run.pausedAt ?? 0)}` : `since ${clockOf(run.startedAt)}${run.nextCheckAt === null ? "" : ` · reminder ${clockOf(run.nextCheckAt)}`}`,
      paused,
      onOpen: () => void (run.practice !== null ? plugin.activateView("today") : plugin.goToCurrent()),
      onTimes: () => plugin.openCorrect(),
      actions,
    };
  }
}
