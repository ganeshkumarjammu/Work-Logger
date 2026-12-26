import { Keymap, Modal, Notice, TFile, normalizePath, type App } from "obsidian";
import { nextId } from "../../shared/time-field";
import { stamp } from "./diary";
import type TaskHubPlugin from "./main";
import { withDayNote } from "./note-log";
import type { Practice } from "./practice-log";

const HEADING = "## Notes";

/** A box for more than one line. Ctrl+Enter sends the form, because Enter is a new line here. */
export function noteField(box: HTMLElement, label: string, placeholder: string): HTMLTextAreaElement {
  const wrap = box.createEl("label", { cls: "vk-field" });
  wrap.createSpan({ text: label });
  const id = nextId("note");
  const area = wrap.createEl("textarea", { attr: { rows: "4", placeholder, "aria-describedby": id } });
  wrap.createSpan({ cls: "vk-err", attr: { id, role: "alert" } });
  area.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key !== "Enter" || !Keymap.isModifier(e, "Mod")) return;
    e.preventDefault();
    area.form?.requestSubmit();
  });
  return area;
}

/** One note per routine, made with the routine itself. The daily note only gets a link. */
export class RitualNotes {
  private readonly app: App;

  constructor(private readonly plugin: TaskHubPlugin) {
    this.app = plugin.app;
  }

  private path(name: string): string {
    // Its entries are dated, so without a folder of its own it lives beside the Day Log.
    const { ritualFolder, dayLogFile } = this.plugin.settings;
    const folder = ritualFolder || (dayLogFile.includes("/") ? dayLogFile.slice(0, dayLogFile.lastIndexOf("/")) : "");
    const file = name.replace(/[\\/:*?"<>|#^[\]]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "") || "Routine";
    return normalizePath(`${folder}/${file}.md`);
  }

  /** In its folder, or wherever you moved it: then its properties say it's a routine's note. */
  find(name: string): TFile | null {
    const path = this.path(name);
    const here = this.app.vault.getAbstractFileByPath(path);
    if (here instanceof TFile) return here;
    const file = path.slice(path.lastIndexOf("/") + 1);
    return this.app.vault.getMarkdownFiles().find((f) => f.name === file && ["routine", "ritual"].includes(String(this.app.metadataCache.getFileCache(f)?.frontmatter?.["type"]))) ?? null;
  }

  private async make(p: Practice): Promise<TFile> {
    const found = this.find(p.name);
    if (found) return found;
    const path = this.path(p.name);
    const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    if (folder && !this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
    const practice = this.app.vault.getAbstractFileByPath(this.plugin.practice.path());
    const record = practice instanceof TFile ? `**Record:** ${this.app.fileManager.generateMarkdownLink(practice, path)}\n` : "";
    return this.app.vault.create(path, `---\ntype: routine\ncreated: ${stamp(Date.now()).slice(0, 10)}\narea:\ntags: []\n---\n\n# ${p.name}\n\n${p.why ? `**Why:** ${p.why}\n` : ""}${record}\n${HEADING}\n`);
  }

  /** Makes the note if it isn't there yet. A problem is told, but never stops the routine itself. */
  async ready(p: Practice): Promise<void> {
    if (this.find(p.name)) return;
    try {
      new Notice(`Its note is ready: ${(await this.make(p)).path}`);
    } catch (e: unknown) {
      new Notice(`Could not make the note for “${p.name}”: ${e instanceof Error ? e.message : String(e)}`, 0);
    }
  }

  async open(p: Practice): Promise<void> {
    try {
      await this.plugin.openPath((await this.make(p)).path, -1, false);
    } catch (e: unknown) {
      new Notice(`Could not open the note: ${e instanceof Error ? e.message : String(e)}`, 0);
    }
  }

  /** Throws when it can't be saved, so your words stay in the window. */
  async write(p: Practice, day: string, words: string): Promise<void> {
    const file = await this.make(p);
    await this.app.vault.process(file, (t) => withDayNote(t, HEADING, day, words));
    this.plugin.record.linkRitual(p.name, day, file);
  }

  /** The day's line in the daily note may be written after the note was. */
  async relink(name: string, day: string): Promise<void> {
    const file = this.find(name);
    if (file && (await this.app.vault.cachedRead(file)).split(/\r?\n/).includes(`### ${day}`)) this.plugin.record.linkRitual(name, day, file);
  }
}

export class RitualNoteModal extends Modal {
  constructor(private readonly plugin: TaskHubPlugin, private readonly p: Practice, private readonly day: string) {
    super(plugin.app);
  }

  override onOpen(): void {
    const { plugin, p } = this;
    this.titleEl.setText(`Note: ${p.name}`);
    const form = this.contentEl.createEl("form", { cls: "vk-form", attr: { novalidate: "" } });
    const box = form.createDiv({ cls: "vk-box" });
    const area = noteField(box, "What did you notice today?", "What went well, what was hard, what to try next…");
    const err = box.querySelector<HTMLElement>(".vk-err");
    const actions = form.createDiv({ cls: "vk-actions" });
    actions.createEl("button", { text: "Open its note", attr: { type: "button" } }).addEventListener("click", () => {
      // Words already typed go with you.
      void this.save(area, err, false).then((ok) => {
        if (!ok) return;
        this.close();
        void plugin.ritualNotes.open(p);
      });
    });
    const submit = actions.createEl("button", { cls: "mod-cta", text: "Save", attr: { type: "submit" } });
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      void this.save(area, err, true).then((ok) => {
        submit.disabled = false;
        if (ok) this.close();
      });
    });
    window.setTimeout(() => area.focus(), 0);
  }

  private async save(area: HTMLTextAreaElement, err: HTMLElement | null, must: boolean): Promise<boolean> {
    const words = area.value.trim();
    if (words === "") {
      if (!must) return true;
      err?.setText("Write something first.");
      area.setAttr("aria-invalid", "true");
      area.focus();
      return false;
    }
    try {
      await this.plugin.ritualNotes.write(this.p, this.day, words);
      new Notice(`Saved in “${this.p.name}”.`);
      return true;
    } catch (e: unknown) {
      err?.setText(`Could not save it: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
