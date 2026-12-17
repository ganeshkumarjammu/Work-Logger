import { PluginSettingTab, Setting, type App } from "obsidian";
import type TaskHubPlugin from "./main";
import { NOTE_WORDS, type NoteVocab } from "./model";
import type { FieldFormat } from "./parse";

export interface TaskHubSettings {
  /** Empty = whole vault. */
  includeFolders: string[];
  excludeFolders: string[];
  /** Each sub-folder (or note directly inside) is a project. */
  projectsFolder: string;
  /** Frontmatter tag that turns a note into a task note (also `type: task`). */
  taskNoteTag: string;
  /** Words written into a task note's frontmatter. */
  noteVocab: NoteVocab;
  /** Checkboxes under these headings are routines, not tasks (e.g. Shutdown). */
  ignoreHeadings: string[];
  /** Checkboxes in notes with these `type:` values are not tasks (e.g. learning notes). */
  ignoreNoteTypes: string[];
  doneDays: number;
  wipLimit: number;
  /** Tasks to finish each day; fills the momentum bar. */
  dailyTarget: number;
  /** Small celebration when a task is finished. */
  celebrate: boolean;
  inboxFile: string;
  /** Quick-add lands under this heading of the inbox file ("" = end of the file). */
  inboxHeading: string;
  fieldFormat: FieldFormat;
}

export const DEFAULT_SETTINGS: TaskHubSettings = {
  includeFolders: [],
  excludeFolders: [".trash"],
  projectsFolder: "Projects",
  taskNoteTag: "task",
  noteVocab: "tasknotes",
  ignoreHeadings: ["Shutdown", "Habits"],
  ignoreNoteTypes: [],
  doneDays: 7,
  wipLimit: 3,
  dailyTarget: 3,
  celebrate: true,
  inboxFile: "Tasks Inbox.md",
  inboxHeading: "",
  fieldFormat: "dataview",
};

export function normalizeFolder(p: string): string {
  return p.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

function stringList(v: unknown, fallback: string[], clean: (s: string) => string): string[] {
  if (!Array.isArray(v)) return fallback;
  return v.filter((x): x is string => typeof x === "string").map(clean).filter((x) => x.length > 0);
}

function str(v: unknown, fallback: string): string {
  return typeof v === "string" ? v : fallback;
}

function int(v: unknown, fallback: number, min: number, max: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
}

/** "## Shutdown" and "Shutdown" are the same heading. */
export const headingName = (h: string): string => h.replace(/^#+\s*/, "").trim();

/** Saved data is untrusted: narrow every field, fall back to defaults. */
export function parseSettings(raw: unknown): TaskHubSettings {
  const d = DEFAULT_SETTINGS;
  if (typeof raw !== "object" || raw === null) return { ...d };
  const r = raw as Record<string, unknown>;
  return {
    includeFolders: stringList(r["includeFolders"], d.includeFolders, normalizeFolder),
    excludeFolders: stringList(r["excludeFolders"], d.excludeFolders, normalizeFolder),
    projectsFolder: normalizeFolder(str(r["projectsFolder"], d.projectsFolder)),
    taskNoteTag: str(r["taskNoteTag"], d.taskNoteTag).replace(/^#/, "").trim(),
    noteVocab: r["noteVocab"] === "workos" ? "workos" : "tasknotes",
    ignoreHeadings: stringList(r["ignoreHeadings"], d.ignoreHeadings, headingName),
    ignoreNoteTypes: stringList(r["ignoreNoteTypes"], d.ignoreNoteTypes, (s) => s.trim().toLowerCase()),
    doneDays: int(r["doneDays"], d.doneDays, 1, 365),
    wipLimit: int(r["wipLimit"], d.wipLimit, 1, 20),
    dailyTarget: int(r["dailyTarget"], d.dailyTarget, 1, 20),
    celebrate: typeof r["celebrate"] === "boolean" ? r["celebrate"] : d.celebrate,
    inboxFile: str(r["inboxFile"], d.inboxFile).trim() || d.inboxFile,
    inboxHeading: str(r["inboxHeading"], d.inboxHeading).trim(),
    fieldFormat: r["fieldFormat"] === "emoji" ? "emoji" : "dataview",
  };
}

const under = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}/`);

export function isIncluded(path: string, s: TaskHubSettings): boolean {
  if (s.excludeFolders.some((f) => under(path, f))) return false;
  return s.includeFolders.length === 0 || s.includeFolders.some((f) => under(path, f));
}

export class TaskHubSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: TaskHubPlugin) {
    super(app, plugin);
  }

  override display(): void {
    const { containerEl } = this;
    containerEl.empty();
    const s = this.plugin.settings;
    const save = async (patch: Partial<TaskHubSettings>): Promise<void> => {
      this.plugin.settings = { ...this.plugin.settings, ...patch };
      await this.plugin.saveSettings();
    };
    const lines = (v: string, clean: (x: string) => string): string[] => v.split("\n").map(clean).filter((x) => x.length > 0);

    new Setting(containerEl).setName("Folders").setHeading();
    new Setting(containerEl)
      .setName("Only look in these folders")
      .setDesc("One folder per line. Leave empty to scan the whole vault.")
      .addTextArea((t) => t.setPlaceholder("01_Journal\n02_Projects").setValue(s.includeFolders.join("\n")).onChange((v) => void save({ includeFolders: lines(v, normalizeFolder) })));
    new Setting(containerEl)
      .setName("Ignore these folders")
      .setDesc("One folder per line. Put templates and archives here so their checkboxes don't show up.")
      .addTextArea((t) => t.setPlaceholder("Templates\nArchive").setValue(s.excludeFolders.join("\n")).onChange((v) => void save({ excludeFolders: lines(v, normalizeFolder) })));
    new Setting(containerEl)
      .setName("Routine headings")
      .setDesc("One heading per line. Checkboxes under these headings are routines (a daily shutdown list), not tasks.")
      .addTextArea((t) => t.setPlaceholder("Shutdown\nHabits").setValue(s.ignoreHeadings.join("\n")).onChange((v) => void save({ ignoreHeadings: lines(v, headingName) })));
    new Setting(containerEl)
      .setName("Note types without tasks")
      .setDesc("One `type:` value per line. Checkboxes in these notes are left off the board.")
      .addTextArea((t) => t.setPlaceholder("project-learning").setValue(s.ignoreNoteTypes.join("\n")).onChange((v) => void save({ ignoreNoteTypes: lines(v, (x) => x.trim().toLowerCase()) })));

    new Setting(containerEl).setName("Projects and task notes").setHeading();
    new Setting(containerEl)
      .setName("Projects folder")
      .setDesc("Each sub-folder, or note directly inside, counts as one project. Notes with `type: project` anywhere also count.")
      .addText((t) => t.setPlaceholder("Projects").setValue(s.projectsFolder).onChange((v) => void save({ projectsFolder: normalizeFolder(v) })));
    new Setting(containerEl)
      .setName("Task note tag")
      .setDesc("A note with this tag in its frontmatter (or `type: task`) becomes one card. Its checkboxes become its subtasks.")
      .addText((t) => t.setPlaceholder("task").setValue(s.taskNoteTag).onChange((v) => void save({ taskNoteTag: v.replace(/^#/, "").trim() })));
    new Setting(containerEl)
      .setName("Task note words")
      .setDesc("What is written into a task note when its status changes. Both kinds are always read.")
      .addDropdown((dd) =>
        dd
          .addOptions({ tasknotes: NOTE_WORDS.tasknotes.label, workos: NOTE_WORDS.workos.label })
          .setValue(s.noteVocab)
          .onChange((v) => void save({ noteVocab: v === "workos" ? "workos" : "tasknotes" })),
      );

    new Setting(containerEl).setName("Momentum").setHeading();
    new Setting(containerEl)
      .setName("Daily target")
      .setDesc("How many tasks finished makes a good day. Small and reachable works best.")
      .addSlider((sl) => sl.setLimits(1, 10, 1).setValue(s.dailyTarget).setDynamicTooltip().onChange((v) => void save({ dailyTarget: v })));
    new Setting(containerEl)
      .setName("Celebrate finished tasks")
      .setDesc("A short message and animation when you finish something. Turned off by your system's reduce-motion setting too.")
      .addToggle((t) => t.setValue(s.celebrate).onChange((v) => void save({ celebrate: v })));

    new Setting(containerEl).setName("Board").setHeading();
    new Setting(containerEl)
      .setName("Do-now limit")
      .setDesc("The board warns when more tasks than this sit in Do now. Three is a good number.")
      .addSlider((sl) => sl.setLimits(1, 10, 1).setValue(s.wipLimit).setDynamicTooltip().onChange((v) => void save({ wipLimit: v })));
    new Setting(containerEl)
      .setName("Show done tasks from the last … days")
      .addSlider((sl) => sl.setLimits(1, 60, 1).setValue(s.doneDays).setDynamicTooltip().onChange((v) => void save({ doneDays: v })));
    new Setting(containerEl)
      .setName("Quick-add file")
      .setDesc("New tasks from the Add button land here.")
      .addText((t) => t.setPlaceholder("Tasks Inbox.md").setValue(s.inboxFile).onChange((v) => void save({ inboxFile: v.trim() || DEFAULT_SETTINGS.inboxFile })));
    new Setting(containerEl)
      .setName("Quick-add heading")
      .setDesc("New tasks go under this heading of that file. Leave empty for the end of the file.")
      .addText((t) => t.setPlaceholder("## Next (this week)").setValue(s.inboxHeading).onChange((v) => void save({ inboxHeading: v.trim() })));
    new Setting(containerEl)
      .setName("Field format")
      .setDesc("How priority and completion date are written into your notes. Both formats are always read.")
      .addDropdown((dd) =>
        dd
          .addOptions({ dataview: "Dataview: [priority:: high]", emoji: "Tasks emoji: ⏫ ✅" })
          .setValue(s.fieldFormat)
          .onChange((v) => void save({ fieldFormat: v === "emoji" ? "emoji" : "dataview" })),
      );
  }
}
