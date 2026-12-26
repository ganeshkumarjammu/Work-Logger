import { ItemView, Notice, Platform } from "obsidian";
import { dayLogger } from "../../shared/api";
import { FOCUS_ICON } from "./focus";
import type TaskHubPlugin from "./main";
import { openEntries, type MenuEntry } from "./move-menu";
import { VIEW_TYPE } from "./view";

/**
 * Phones hide the ribbon behind a menu, so one button sits in the top bar of every note.
 * Tapping it opens everything Task Hub and Day Logger offer; tapping beside the menu closes it.
 * Uses addAction, the official way in: Obsidian's newer native phone bars show the button too.
 */
export class PhoneHeader {
  private readonly buttons = new Map<ItemView, HTMLElement>();

  constructor(private readonly plugin: TaskHubPlugin) {
    if (!Platform.isMobile) return;
    const { workspace } = plugin.app;
    workspace.onLayoutReady(() => this.sync());
    plugin.registerEvent(workspace.on("layout-change", () => this.sync()));
    plugin.registerEvent(workspace.on("active-leaf-change", () => this.sync()));
    plugin.register(plugin.focus.onChange(() => this.buttons.forEach((b) => this.paint(b))));
    plugin.register(() => this.clear());
  }

  /** Adds the button to views that don't have it yet, and forgets closed views. */
  sync(): void {
    if (!Platform.isMobile) return;
    if (!this.plugin.settings.showPhoneHeader) {
      this.clear();
      return;
    }
    const open = new Set<ItemView>();
    this.plugin.app.workspace.iterateRootLeaves((leaf) => {
      const view = leaf.view;
      if (!(view instanceof ItemView)) return;
      open.add(view);
      if (this.buttons.has(view)) return;
      const b = view.addAction(FOCUS_ICON, "Task Hub menu", () => openEntries(b, this.entries(view, b)));
      this.paint(b);
      this.buttons.set(view, b);
    });
    for (const view of [...this.buttons.keys()]) if (!open.has(view)) this.buttons.delete(view);
  }

  private entries(view: ItemView, at: HTMLElement): MenuEntry[] {
    const { plugin } = this;
    return [
      ...(view.getViewType() === VIEW_TYPE ? [] : [{ title: "Open Task Hub", icon: "kanban", run: () => void plugin.activateView() }]),
      ...(plugin.focus.run ? plugin.focusEntries(at) : [{ title: "Start focus on a task", icon: FOCUS_ICON, run: () => plugin.startFocus() }]),
      ...(dayLogger(plugin.app)?.headerEntries?.() ?? []),
      { title: "Hide this button", icon: "eye-off", run: () => this.hide() },
    ];
  }

  private hide(): void {
    this.plugin.settings = { ...this.plugin.settings, showPhoneHeader: false };
    void this.plugin.saveSettings();
    new Notice("Button hidden. To bring it back: Settings → Task Hub → Running task on screen.", 8000);
  }

  private paint(el: HTMLElement): void {
    const on = this.plugin.focus.run !== null;
    const label = on ? "Task Hub menu, focus is running" : "Task Hub menu";
    if (el.getAttribute("aria-label") === label && el.hasClass("is-active") === on) return;
    el.setAttr("aria-label", label);
    el.toggleClass("is-active", on);
  }

  private clear(): void {
    this.buttons.forEach((b) => b.remove());
    this.buttons.clear();
  }
}
