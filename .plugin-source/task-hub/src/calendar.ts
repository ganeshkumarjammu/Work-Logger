import { type EventRef, type WorkspaceLeaf } from "obsidian";
import { KIND_WORD, byDay, comingUp, dayWords, nextDay, type DayItem } from "./agenda";
import type TaskHubPlugin from "./main";
import { formatDate, todayIso } from "./ui";

/** The Calendar plugin's view, and the event it sends so that others can add to its days. */
const CALENDAR = "calendar";
const OPENED = "calendar:open";
const MAX_DOTS = 3;
const MAX_LISTED = 15;

interface Dot {
  className: string;
  color: string;
  isFilled: boolean;
}
interface DayLook {
  dots?: Dot[];
  classes?: string[];
  dataAttributes?: Record<string, string>;
}
interface Source {
  getDailyMetadata: (date: { format: (f: string) => string }) => Promise<DayLook>;
  getWeeklyMetadata: () => Promise<DayLook>;
}

const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });

/** Shows tasks and goals on the Calendar plugin's month: dots, names on hover, and a list under it. Without that plugin it does nothing. */
export class CalendarTasks {
  private days = new Map<string, DayItem[]>();
  private attached = false;
  private live = true;
  private readonly panels = new Map<HTMLElement, { el: HTMLElement; key: string }>();

  private readonly source: Source = {
    getDailyMetadata: async (date) => {
      const items = this.mode() === "off" ? [] : (this.days.get(date.format("YYYY-MM-DD")) ?? []);
      if (items.length === 0) return {};
      return {
        dots: items.slice(0, MAX_DOTS).map((i) => ({ className: `th-cal-${i.kind}`, color: "default", isFilled: true })),
        dataAttributes: { "aria-label": dayWords(items) },
      };
    },
    getWeeklyMetadata: async () => ({}),
  };

  constructor(private readonly plugin: TaskHubPlugin) {
    const { workspace } = plugin.app;
    const on = workspace.on.bind(workspace) as unknown as (name: string, run: (sources: unknown) => void) => EventRef;
    plugin.registerEvent(on(OPENED, (sources) => {
      if (!Array.isArray(sources)) return;
      sources.push(this.source);
      this.attached = true;
      window.setTimeout(() => this.refresh(), 0);
    }));
    plugin.registerEvent(workspace.on("layout-change", () => this.paint()));
    plugin.register(plugin.index.onChange(() => this.refresh()));
    plugin.register(() => {
      this.live = false;
      this.days.clear();
      this.panels.forEach((p) => p.el.remove());
      this.leaves().forEach((l) => this.tick(l));
    });
    workspace.onLayoutReady(() => void this.reopen());
  }

  private mode(): "off" | "dots" | "list" {
    return this.live ? this.plugin.settings.calendar : "off";
  }

  private leaves(): WorkspaceLeaf[] {
    return this.plugin.app.workspace.getLeavesOfType(CALENDAR).filter((l) => (l as unknown as { isDeferred?: boolean }).isDeferred !== true);
  }

  /** The calendar was already open when Task Hub was switched on: it only asks for sources when it opens. */
  private async reopen(): Promise<void> {
    if (this.attached) return;
    for (const leaf of this.leaves()) {
      await leaf.setViewState({ type: "empty" });
      await leaf.setViewState({ type: CALENDAR });
    }
  }

  refresh(): void {
    if (!this.live) return;
    this.days = byDay(this.plugin.index.tasks(), this.plugin.index.goals(), this.plugin.index.projects());
    this.leaves().forEach((l) => this.tick(l));
    this.paint();
  }

  /** Asks the calendar to draw its days again. */
  private tick(leaf: WorkspaceLeaf): void {
    const cal = (leaf.view as unknown as { calendar?: { tick?: unknown } }).calendar;
    if (typeof cal?.tick === "function") (cal.tick as () => void).call(cal);
  }

  private paint(): void {
    const hosts = new Set(this.mode() === "list" ? this.leaves().map((l) => (l.view as unknown as { contentEl?: unknown }).contentEl).filter((x): x is HTMLElement => x instanceof HTMLElement) : []);
    for (const [host, p] of [...this.panels]) {
      if (hosts.has(host) && p.el.parentElement === host) continue;
      p.el.remove();
      this.panels.delete(host);
    }
    for (const host of hosts) {
      const p = this.panels.get(host) ?? { el: host.createEl("section", { cls: "th-agenda", attr: { "aria-label": "Tasks coming up" } }), key: "" };
      this.panels.set(host, p);
      this.draw(p);
    }
  }

  private draw(p: { el: HTMLElement; key: string }): void {
    const today = todayIso();
    const up = comingUp(this.days, today, MAX_LISTED);
    const key = JSON.stringify([today, up.more, up.days.map((d) => [d.day, d.items.map((i) => [i.path, i.title, i.kind, "task" in i ? i.task.id : ""])])]);
    // Drawn again only when something changed, so keyboard focus isn't lost.
    if (key === p.key) return;
    p.key = key;
    p.el.empty();
    p.el.createEl("h4", { text: "Coming up" });
    if (up.days.length === 0) p.el.createEl("p", { cls: "th-agenda-hint", text: "No tasks with a date. In Task Hub, click the calendar icon on a task to give it one." });
    for (const { day, items } of up.days) {
      const name = day === today ? "Today" : day === nextDay(today) ? "Tomorrow" : weekday.format(new Date(`${day}T00:00:00`));
      p.el.createEl("h5", { text: name });
      const ul = p.el.createEl("ul");
      for (const item of items) {
        const b = ul.createEl("li").createEl("button", { attr: { type: "button", title: `Open ${item.title}` } });
        b.createSpan({ cls: `th-agenda-dot is-${item.kind}`, attr: { "aria-hidden": "true" } });
        const words = b.createSpan({ cls: "th-agenda-words", text: item.title });
        if (item.kind !== "do") words.createSpan({ cls: "th-agenda-hint", text: ` ${KIND_WORD[item.kind].toLowerCase()}` });
        else if (item.task.due !== null) words.createSpan({ cls: "th-agenda-hint", text: ` due ${formatDate(item.task.due)}` });
        b.addEventListener("click", () => void ("task" in item ? this.plugin.openTask(item.task, false) : this.plugin.openPath(item.path, -1, false)));
      }
    }
    if (up.more > 0) p.el.createEl("p", { cls: "th-agenda-hint", text: `${up.more} more later` });
  }
}
