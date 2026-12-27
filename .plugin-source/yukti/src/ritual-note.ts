import { Keymap, Modal, Notice, TFile, normalizePath, type App } from "obsidian";
import { nextId } from "../../shared/time-field";
import { stamp } from "./diary";
import type YuktiPlugin from "./main";
import { retitle, withDayNote } from "./note-log";
import type { Practice } from "./practice-log";
import { fileNameOf, withPlans } from "./routine-file";
import { QUESTION, ROUTINE_TEMPLATE, withLesson, withTemplate, hasLesson, type Lesson } from "./skill";
import { cleanFieldText } from "./model";
import { routineFolder } from "./routine-store";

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

/** Asked after every time, of every routine: did what you tried help, and what's next? Both can be left out. */
export function lessonFields(box: HTMLElement, tried: string | null): { input: HTMLInputElement; read: () => Lesson } {
  let helped: boolean | null = null;
  if (tried !== null) {
    const id = nextId("tried");
    const row = box.createDiv({ cls: "th-tried", attr: { role: "group", "aria-labelledby": id } });
    const words = row.createDiv({ cls: "th-tried-words", attr: { id } });
    words.createSpan({ cls: "th-tried-ask", text: "Did it help?" });
    words.createSpan({ text: ` ${tried}` });
    const all = [true, false].map((v) => ({ v, b: row.createEl("button", { text: v ? "Yes" : "No", attr: { type: "button", "aria-pressed": "false", title: v ? "Moves it to “What works”" : "Moves it to “What doesn't work”" } }) }));
    for (const { v, b } of all) b.addEventListener("click", () => {
      // The same one again takes the answer back.
      helped = helped === v ? null : v;
      for (const x of all) x.b.setAttr("aria-pressed", String(helped === x.v));
    });
  }
  const wrap = box.createEl("label", { cls: "vk-field" });
  wrap.createSpan({ text: QUESTION });
  const input = wrap.createEl("input", { type: "text", attr: { placeholder: "Optional. You'll see it when you start again", autocomplete: "off" } });
  return { input, read: () => ({ tried, helped, next: cleanFieldText(input.value) }) };
}

/** One note per routine, made with the routine itself: its plan, its times and your words. The daily note only gets a link. */
export class RitualNotes {
  private readonly app: App;

  constructor(private readonly plugin: YuktiPlugin) {
    this.app = plugin.app;
  }

  /** The headings a routine's note uses itself. */
  private own(): string[] {
    return ["## Summary", HEADING, this.plugin.settings.taskLogHeading];
  }

  private path(name: string): string {
    return normalizePath(`${routineFolder(this.plugin.settings)}/${fileNameOf(name)}.md`);
  }

  /** In its folder, or wherever you moved it: then its properties say it's a routine's note. */
  find(name: string): TFile | null {
    const known = this.plugin.practice.find(name);
    if (known) return known.file;
    const path = this.path(name);
    const here = this.app.vault.getAbstractFileByPath(path);
    if (here instanceof TFile) return here;
    const file = path.slice(path.lastIndexOf("/") + 1);
    return this.app.vault.getMarkdownFiles().find((f) => f.name === file && ["routine", "ritual"].includes(String(this.app.metadataCache.getFileCache(f)?.frontmatter?.["type"]))) ?? null;
  }

  /** The note, made now if it isn't there. Throws when it can't be. */
  async make(p: Pick<Practice, "name" | "why">): Promise<TFile> {
    const found = this.find(p.name);
    if (found) return found;
    const path = this.path(p.name);
    const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    if (folder && !this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
    const text = `---\ntype: routine\ncreated: ${stamp(Date.now()).slice(0, 10)}\narea:\ntags: []\n---\n\n# ${p.name}\n\n${p.why ? `**Why:** ${p.why}\n\n` : ""}${HEADING}\n`;
    const file = await this.app.vault.create(path, text);
    this.plugin.practice.put(file, text);
    return file;
  }

  /** Puts your template, or the built-in one, into a new routine's note. */
  async fill(p: Practice, file: TFile): Promise<void> {
    const at = this.plugin.settings.skillTemplate;
    const own = at ? this.app.vault.getAbstractFileByPath(at.endsWith(".md") ? at : `${at}.md`) : null;
    const template = own instanceof TFile ? await this.app.vault.cachedRead(own) : ROUTINE_TEMPLATE;
    await this.plugin.practice.write(file, (t) => withTemplate(t, template, { title: p.name, date: stamp(Date.now()).slice(0, 10) }, this.own()));
  }

  /** Changes the plan lines of a routine that has a note. */
  async plans(name: string, change: (plans: Practice[]) => Practice[]): Promise<void> {
    const known = this.plugin.practice.find(name);
    if (!known) throw new Error(`the note of “${name}” is gone.`);
    const next = change(known.note.plans);
    await this.plugin.practice.write(known.file, (t) => withPlans(t, next));
  }

  /** The note a new name would get, when another one is already there. */
  taken(from: string, to: string): boolean {
    const mine = this.find(from);
    return this.app.vault.getAbstractFileByPath(this.renamed(mine, to)) !== null && mine?.path !== this.renamed(mine, to);
  }

  private renamed(file: TFile | null, name: string): string {
    const path = this.path(name);
    const base = path.slice(path.lastIndexOf("/") + 1);
    if (!file) return path;
    const folder = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/") + 1) : "";
    return `${folder}${base}`;
  }

  /** The title, the reason and the file's name follow. Obsidian changes the links to it. */
  async retitle(from: Practice, to: Practice, plans: readonly Practice[]): Promise<void> {
    const file = this.find(from.name);
    if (!file) throw new Error(`the note of “${from.name}” is gone.`);
    await this.plugin.practice.write(file, (t) => withPlans(retitle(t, from, to), plans));
    const path = this.renamed(file, to.name);
    const was = file.path;
    if (path === was) return;
    await this.app.fileManager.renameFile(file, path);
    this.plugin.practice.drop(was);
    await this.plugin.practice.update(file);
  }

  async open(p: Practice): Promise<void> {
    try {
      await this.plugin.openPath((await this.make(p)).path, -1, false);
    } catch (e: unknown) {
      new Notice(`Could not open the note: ${e instanceof Error ? e.message : String(e)}`, 0);
    }
  }

  /** Throws when it can't be saved, so your words stay in the window. */
  async write(p: Practice, day: string, words: string, lesson: Lesson): Promise<void> {
    const file = await this.make(p);
    await this.plugin.practice.write(file, (t) => withLesson(words === "" ? t : withDayNote(t, HEADING, day, words), lesson, this.own()));
  }
}

export class RitualNoteModal extends Modal {

  constructor(private readonly plugin: YuktiPlugin, private readonly p: Practice, private readonly day: string) {
    super(plugin.app);
  }

  override onOpen(): void {
    const { plugin, p } = this;
    this.titleEl.setText(`Note: ${p.name}`);
    const form = this.contentEl.createEl("form", { cls: "vk-form", attr: { novalidate: "" } });
    const box = form.createDiv({ cls: "vk-box" });
    const area = noteField(box, "What did you notice today?", "What went well, what was hard, what to try next…");
    const err = box.querySelector<HTMLElement>(".vk-err");
    const lesson = lessonFields(box, plugin.practice.find(p.name)?.note.next ?? null).read;
    const actions = form.createDiv({ cls: "vk-actions" });
    actions.createEl("button", { text: "Open its note", attr: { type: "button" } }).addEventListener("click", () => {
      // Words already typed go with you.
      void this.save(area, err, lesson(), false).then((ok) => {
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
      void this.save(area, err, lesson(), true).then((ok) => {
        submit.disabled = false;
        if (ok) this.close();
      });
    });
    window.setTimeout(() => area.focus(), 0);
  }

  private async save(area: HTMLTextAreaElement, err: HTMLElement | null, lesson: Lesson, must: boolean): Promise<boolean> {
    const words = area.value.trim();
    if (words === "" && !hasLesson(lesson)) {
      if (!must) return true;
      err?.setText("Write something first.");
      area.setAttr("aria-invalid", "true");
      area.focus();
      return false;
    }
    try {
      await this.plugin.ritualNotes.write(this.p, this.day, words, lesson);
      new Notice(lesson.helped ? `One more thing that works, in “${this.p.name}”.` : `Saved in “${this.p.name}”.`);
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
