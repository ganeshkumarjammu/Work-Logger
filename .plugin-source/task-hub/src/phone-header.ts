import { ItemView, Platform } from "obsidian";
import { FOCUS_ICON } from "./focus";
import type TaskHubPlugin from "./main";
import { VIEW_TYPE } from "./view";

interface HeaderIcons {
  hub: HTMLElement | null;
  focus: HTMLElement;
}

/**
 * Phones hide the ribbon behind a menu, so Task Hub and Focus also sit in the top bar of every note.
 * Uses addAction, the official way in: Obsidian's newer native phone bars show those buttons too.
 */
export class PhoneHeader {
  private readonly icons = new Map<ItemView, HeaderIcons>();

  constructor(private readonly plugin: TaskHubPlugin) {
    if (!Platform.isMobile) return;
    const { workspace } = plugin.app;
    workspace.onLayoutReady(() => this.sync());
    plugin.registerEvent(workspace.on("layout-change", () => this.sync()));
    plugin.registerEvent(workspace.on("active-leaf-change", () => this.sync()));
    plugin.register(plugin.focus.onChange(() => this.icons.forEach((i) => this.paint(i.focus))));
    plugin.register(() => this.clear());
  }

  /** Adds the icons to views that don't have them yet, and forgets closed views. */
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
      if (!this.icons.has(view)) this.icons.set(view, this.add(view));
    });
    for (const view of [...this.icons.keys()]) if (!open.has(view)) this.icons.delete(view);
  }

  private add(view: ItemView): HeaderIcons {
    const focus = view.addAction(FOCUS_ICON, "Start focus", () => this.plugin.toggleFocus(focus));
    this.paint(focus);
    const hub = view.getViewType() === VIEW_TYPE ? null : view.addAction("kanban", "Open Task Hub", () => void this.plugin.activateView());
    return { hub, focus };
  }

  private paint(el: HTMLElement): void {
    const on = this.plugin.focus.run !== null;
    const label = on ? "Focus running: pause, change or stop" : "Start focus";
    if (el.getAttribute("aria-label") === label && el.hasClass("is-active") === on) return;
    el.setAttr("aria-label", label);
    el.toggleClass("is-active", on);
  }

  private clear(): void {
    for (const i of this.icons.values()) {
      i.hub?.remove();
      i.focus.remove();
    }
    this.icons.clear();
  }
}
