import { Menu, Modal, Notice, type App } from "obsidian";
import { IGNORED, PRIORITIES, PRIORITY_CYCLE, PRIORITY_ICON, SOMEDAY, STATUSES, STATUS_ICON, STATUS_ORDER, cleanListName, type Task } from "./model";
import { DayModal } from "./day-modal";
import { TimeModal } from "./time-modal";
import { todayIso, setPriority, setStatus, type PaneHost } from "./ui";
import { addDays } from "./insight";

export interface MenuEntry {
  title: string;
  icon: string;
  checked?: boolean;
  run: () => void;
}

/** A small menu under a button. */
export function openEntries(at: HTMLElement, entries: readonly MenuEntry[]): void {
  const menu = new Menu();
  for (const e of entries) menu.addItem((i) => i.setTitle(e.title).setIcon(e.icon).onClick(e.run));
  const r = at.getBoundingClientRect();
  menu.showAtPosition({ x: r.left, y: r.bottom });
}

/** What any task can do from any screen: open its note, change its status, change its priority. */
export function taskEntries(host: PaneHost, task: Task): MenuEntry[][] {
  const tomorrow = addDays(todayIso(), 1);
  const later = task.status !== "done" && !(task.status === "open" && task.scheduled === tomorrow);
  return [
    [{ title: `Open “${task.sourceName}”`, icon: "external-link", run: () => void host.plugin.openTask(task, false) },
      ...(later ? [{ title: "Do tomorrow", icon: "moon", run: () => void host.act(`Tomorrow: ${task.title}`, () => host.plugin.apply(task, { status: "open", scheduled: tomorrow })) }] : [])],
    STATUS_ORDER.filter((s) => s !== "someday").map((s) => ({ title: STATUSES[s].label, icon: STATUS_ICON[s], checked: s === task.status, run: () => {
      if (s !== task.status) setStatus(host, task, s, STATUSES[s].label);
    } })),
    PRIORITY_CYCLE.map((p) => ({ title: p === "none" ? "No priority" : `${PRIORITIES[p].label} priority`, icon: PRIORITY_ICON[p], checked: p === task.priority, run: () => setPriority(host, task, p) })),
  ];
}

/** Every place a task can go when it isn't for now. `before` holds the screen's own actions, in groups. Lists are the user's own; Ignore hides one checkbox for good. */
export function openMoveMenu(host: PaneHost, task: Task, at: HTMLElement, before: readonly (readonly MenuEntry[])[] = []): void {
  const move = (list: string): void => {
    const label = list === IGNORED ? "Ignored" : `Moved to ${list}`;
    void host.act(`${label}: ${task.title}`, () => host.plugin.apply(task, { status: "someday", list: list === SOMEDAY ? null : list }));
  };
  const here = task.status === "someday" ? (task.list ?? SOMEDAY) : null;
  const menu = new Menu();
  for (const group of before) {
    for (const e of group) menu.addItem((i) => i.setTitle(e.title).setIcon(e.icon).setChecked(e.checked ?? false).onClick(e.run));
    if (group.length > 0) menu.addSeparator();
  }
  if (task.status !== "done") menu.addItem((i) => i.setTitle("Change dates…").setIcon("calendar").onClick(() => new DayModal(host, task).open()));
  menu.addItem((i) => i.setTitle("Time spent…").setIcon("history").onClick(() => new TimeModal(host.plugin, task).open()));
  menu.addSeparator();
  for (const name of [SOMEDAY, ...host.plugin.settings.lists]) {
    menu.addItem((i) => i.setTitle(name).setIcon("list").setChecked(name === here).onClick(() => move(name)));
  }
  menu.addItem((i) => i.setTitle("New list…").setIcon("plus").onClick(() => {
    new NewListModal(host.plugin.app, host.plugin.settings.lists, async (name) => {
      if (!host.plugin.settings.lists.includes(name)) {
        host.plugin.settings = { ...host.plugin.settings, lists: [...host.plugin.settings.lists, name] };
        await host.plugin.saveStats();
      }
      move(name);
    }).open();
  }));
  menu.addSeparator();
  menu.addItem((i) => i.setTitle("Ignore this checkbox").setIcon("eye-off").setChecked(here === IGNORED).onClick(() => move(IGNORED)));
  menu.addItem((i) => i.setTitle(`Ignore every checkbox in “${task.sourceName}”`).setIcon("file-x").onClick(() => {
    void host.act(`Ignored the note: ${task.sourceName}`, () => host.plugin.writer.setNoteIgnored(task.path, true));
  }));
  const r = at.getBoundingClientRect();
  menu.showAtPosition({ x: r.left, y: r.bottom });
}

class NewListModal extends Modal {
  constructor(app: App, private readonly existing: readonly string[], private readonly onSubmit: (name: string) => Promise<void>) {
    super(app);
  }

  override onOpen(): void {
    this.titleEl.setText("New list");
    const form = this.contentEl.createEl("form", { cls: "th-quick" });
    const label = form.createDiv({ cls: "vk-box" }).createEl("label", { cls: "th-quick-field" });
    label.createSpan({ text: "List name" });
    const input = label.createEl("input", { type: "text", attr: { placeholder: "Waiting for someone", autocomplete: "off", "aria-describedby": "th-list-err" } });
    const err = form.createEl("p", { cls: "th-quick-err", attr: { id: "th-list-err", role: "alert" } });
    form.createEl("button", { type: "submit", text: "Create list and move", cls: "mod-cta" });
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      const name = cleanListName(input.value);
      if (!name) {
        err.setText("Write a name first.");
        input.setAttr("aria-invalid", "true");
        input.focus();
        return;
      }
      const same = [SOMEDAY, ...this.existing].find((x) => x.toLowerCase() === name.toLowerCase());
      this.close();
      void this.onSubmit(same ?? name).catch((e2: unknown) => new Notice(`Could not create the list: ${e2 instanceof Error ? e2.message : String(e2)}`));
    });
    window.setTimeout(() => input.focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
