import { Plugin, TFile, debounce } from "obsidian";
import { workOs, type WorkOsApi } from "./bridge";
import { TaskIndex } from "./index";
import { QuickAddModal } from "./quick-add";
import { DEFAULT_SETTINGS, TaskHubSettingTab, parseSettings, type TaskHubSettings } from "./settings";
import { TaskHubView, VIEW_TYPE } from "./view";
import { TaskWriter } from "./writer";

interface SettingsHost {
  setting?: { open(): void; openTabById(id: string): void };
}

export default class TaskHubPlugin extends Plugin {
  settings: TaskHubSettings = { ...DEFAULT_SETTINGS };
  index!: TaskIndex;
  writer!: TaskWriter;
  private resolvedOnce = false;
  private readonly rebuildSoon = debounce(() => void this.index.rebuild(), 600, true);

  override async onload(): Promise<void> {
    this.settings = parseSettings(await this.loadData());
    this.index = new TaskIndex(this.app, () => this.settings);
    this.writer = new TaskWriter(this.app, () => this.settings, () => this.workOs());

    this.registerView(VIEW_TYPE, (leaf) => new TaskHubView(leaf, this));
    this.addRibbonIcon("kanban", "Open Task Hub", () => void this.activateView());
    this.addCommand({ id: "open-board", name: "Open board", callback: () => void this.activateView() });
    this.addCommand({ id: "quick-add", name: "Add a task", callback: () => this.openQuickAdd() });
    this.addCommand({ id: "rescan", name: "Rescan vault", callback: () => void this.index.rebuild() });
    this.addSettingTab(new TaskHubSettingTab(this.app, this));

    this.registerEvent(this.app.metadataCache.on("changed", (file) => void this.index.update(file)));
    this.registerEvent(
      this.app.metadataCache.on("resolved", () => {
        if (this.resolvedOnce) return;
        this.resolvedOnce = true;
        void this.index.rebuild();
      }),
    );
    this.registerEvent(this.app.vault.on("delete", (file) => this.index.remove(file.path)));
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        this.index.remove(oldPath);
        if (file instanceof TFile) void this.index.update(file);
      }),
    );
    this.app.workspace.onLayoutReady(() => void this.index.rebuild());
  }

  /** Work OS Logger's timer, looked up each time so turning that plugin on or off needs no restart. */
  workOs(): WorkOsApi | null {
    return workOs(this.app);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.rebuildSoon();
  }

  openQuickAdd(): void {
    new QuickAddModal(this.app, (text, priority) => this.writer.addTask(text, priority)).open();
  }

  openSettings(): void {
    const host = this.app as unknown as SettingsHost;
    host.setting?.open();
    host.setting?.openTabById(this.manifest.id);
  }

  async activateView(): Promise<void> {
    const { workspace } = this.app;
    const existing = workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? workspace.getLeaf("tab");
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await workspace.revealLeaf(leaf);
  }
}
