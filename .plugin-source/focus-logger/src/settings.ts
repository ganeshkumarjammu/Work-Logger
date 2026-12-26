import { MarkdownRenderer, PluginSettingTab, Setting, type App } from "obsidian";
import { taskHub } from "../../shared/api";
import { BANNER_PLACES, PHONE_PLACES, PLACE_LABEL } from "../../shared/banner";
import { dailyPath, templateHeadings } from "../../shared/daily";
import { colourSettings } from "../../shared/frame";
import { asHeading } from "../../shared/sections";
import { DEFAULTS, KINDS, KIND_INFO, PART_STYLES, cleanTag, isStyle, parseSaveTo, type Kind, type Place, type Settings } from "./data";
import { formatLine, noteLine } from "./lines";
import type DayLoggerPlugin from "./main";
import { describeTasks } from "./notes";

export class DayLoggerSettings extends PluginSettingTab {
  private readonly open = new Set<string>(["Where lines are written"]);

  constructor(app: App, private readonly plugin: DayLoggerPlugin) {
    super(app, plugin);
  }

  private group(name: string, about: string): HTMLElement {
    const box = this.containerEl.createEl("details", { cls: "dl-group" });
    box.open = this.open.has(name);
    box.addEventListener("toggle", () => (box.open ? this.open.add(name) : this.open.delete(name)));
    const sum = box.createEl("summary");
    sum.createSpan({ cls: "dl-group-name", text: name });
    sum.createSpan({ cls: "dl-group-about", text: about });
    return box.createDiv({ cls: "dl-group-body" });
  }

  override display(): void {
    const { containerEl, app, plugin } = this;
    containerEl.empty();
    const s = plugin.settings;
    const samples: (() => void)[] = [];
    const save = async (patch: Partial<Settings>): Promise<void> => {
      await plugin.change(patch);
      for (const f of samples) f();
    };
    const toggle = (to: HTMLElement, name: string, desc: string, on: boolean, set: (v: boolean) => Partial<Settings>): Setting =>
      new Setting(to).setName(name).setDesc(desc).addToggle((t) => t.setValue(on).onChange((v) => void save(set(v))));
    const text = (to: HTMLElement, name: string, desc: string, value: string, placeholder: string, set: (v: string) => Partial<Settings>): Setting =>
      new Setting(to).setName(name).setDesc(desc).addText((t) => t.setPlaceholder(placeholder).setValue(value).onChange((v) => void save(set(v))));

    // ---------- 1. where ----------
    const where = this.group("Where lines are written", "The note, the heading and the tag for each kind");
    const today = (): string => `Today's note: ${dailyPath(app, plugin.settings, Date.now())}. Leave empty to follow Periodic Notes or Daily notes.`;
    const folder = text(where, "Daily note folder", today(), s.dailyFolder, "Follow the daily notes plugin", (v) => ({ dailyFolder: v.trim().replace(/\/+$/, "") }));
    text(where, "Name of the daily note", "A date pattern like YYYY-MM-DD. Leave empty to follow Periodic Notes or Daily notes.", s.dailyFormat, "Follow the daily notes plugin", (v) => ({ dailyFormat: v.trim() }));
    samples.push(() => folder.setDesc(today()));
    const headings = templateHeadings(app, s);
    this.heading(where, "Heading in the daily note", "Lines go in time order under it. It's added if it's missing.", s.dailyHeading, DEFAULTS.dailyHeading, headings, (v) => save({ dailyHeading: asHeading(v, DEFAULTS.dailyHeading) }));
    for (const k of KINDS) this.kind(where, k, headings, (p) => save({ places: { ...plugin.settings.places, [k]: { ...plugin.settings.places[k], ...p } } }));
    this.heading(where, "Heading in a task note", "Used when you attach a task or project to a line.", s.taskHeading, DEFAULTS.taskHeading, [], (v) => save({ taskHeading: asHeading(v, DEFAULTS.taskHeading) }));
    new Setting(where).setName("Lines with a task go in").setDesc("The windows remember your last choice, which also changes this.")
      .addDropdown((d) => d.addOptions({ both: "Both notes", daily: "Daily note only", task: "Task note only" }).setValue(s.saveTo).onChange((v) => void save({ saveTo: parseSaveTo(v) })));

    // ---------- 2. look ----------
    const look = this.group("How a line looks", "Only new lines change; old ones stay as they are");
    const sample = look.createDiv({ cls: "dl-sample", attr: { "aria-label": "Sample" } });
    const draw = (): void => {
      sample.empty();
      const now = plugin.settings;
      const md = [formatLine(now, { time: "14:30-15:00", text: "Wrote the report", duration: "30 min", minutes: 30, task: "Portfolio site" }), noteLine(now, "idea", "15:10", "weekly summary by script", "", now.places.idea.tag)].join("\n");
      void MarkdownRenderer.render(app, md, sample, "", plugin);
    };
    samples.push(draw);
    draw();
    for (const [key, name, desc] of [["timeStyle", "Time", "Start and end."], ["textStyle", "Text", "What you did."], ["durationStyle", "Length", "How long it took, or “running”."]] as const) {
      new Setting(look).setName(name).setDesc(desc).addDropdown((d) => d.addOptions(PART_STYLES).setValue(s[key]).onChange((v) => void save({ [key]: isStyle(v) ? v : DEFAULTS[key] })));
    }
    text(look, "Your own format", "For activities. Uses {time}, {text}, {duration} and {task}. Leave empty to use the three styles above.", s.customFormat, "{time} **{text}** _{duration}_ ({task})", (v) => ({ customFormat: v }));

    toggle(look, "Also write minutes as [mins:: 45]", "After the time, on activities with a length, so Work OS Logger or a Dataview table can add them up.", s.minsField, (v) => ({ minsField: v }));

    const colours = this.group("Colours", "The running bar and the windows");
    if (taskHub(app)?.colours) new Setting(colours).setName("Running bar and windows").setDesc("Chosen in Task Hub's settings, under Colours, so both plugins look the same.");
    else colourSettings(colours, s, (patch) => void save(patch));

    // ---------- 3. timer ----------
    const timer = this.group("Timer", "Reminders, and where the running timer shows");
    new Setting(timer).setName("Remind me after … minutes").setDesc("The usual choice in the Start window. Asks “Still doing this?”. 0 = no reminder.")
      .addSlider((sl) => sl.setLimits(0, 120, 5).setValue(s.remind).setDynamicTooltip().onChange((v) => void save({ remind: v })));
    for (const [key, name, desc, places] of [["bannerComputer", "Running bar on a computer", "What's running, the clock, Pause and Stop. The small button turns it into a little timer you can drag anywhere.", BANNER_PLACES], ["bannerPhone", "Running bar on a phone", "The same, floating over the note.", PHONE_PLACES]] as const) {
      new Setting(timer).setName(name).setDesc(desc).addDropdown((d) => d.addOptions(Object.fromEntries(places.map((p) => [p, key === "bannerPhone" && p !== "off" ? (p === "top" ? "Top" : "Bottom") : PLACE_LABEL[p]]))).setValue(s[key]).onChange((v) => void save({ [key]: BANNER_PLACES.find((p) => p === v) ?? DEFAULTS[key] })));
    }

    // ---------- 4. together ----------
    const hub = this.group("Together with Task Hub", taskHub(app) ? "Task Hub is on" : "Task Hub isn't on, so these do nothing yet");
    toggle(hub, "One timer at a time", "If Task Hub's or Work OS Logger's timer is running, asks to pause it first, and offers to go back to it afterwards.", s.oneClock, (v) => ({ oneClock: v }));
    toggle(hub, "Offer Task Hub's tasks", "Open tasks come first when you choose a task.", s.offerTasks, (v) => ({ offerTasks: v }));
    toggle(hub, "Count time in the task", "Time you log on a task is added to its total in Task Hub, once.", s.countInTask, (v) => ({ countInTask: v }));
    toggle(hub, "Offer “Task to do” in the Log window", "For something you still have to do. It goes to Task Hub's inbox and isn't written in the log.", s.offerAddTask, (v) => ({ offerAddTask: v }));

    // ---------- 5. task notes ----------
    const tasks = this.group("Task notes", "Which notes count as tasks, and the TaskNotes plugin");
    text(tasks, "Folder with tasks", `Now: ${describeTasks(app, s)}.`, s.taskFolder, "Follow TaskNotes", (v) => ({ taskFolder: v.trim().replace(/\/+$/, "") }));
    toggle(tasks, "Keep TaskNotes' times too", "Also writes the timeEntries property, for the TaskNotes plugin.", s.syncTaskNotesTimeEntries, (v) => ({ syncTaskNotesTimeEntries: v }));
    new Setting(tasks).setName("Last task").setDesc(s.lastTaskPath ? `${s.lastTaskPath} is filled in for you next time.` : "None.")
      .addButton((b) => b.setButtonText("Forget").setDisabled(!s.lastTaskPath).onClick(() => void save({ lastTaskPath: "" }).then(() => this.display())));
  }

  private kind(to: HTMLElement, k: Kind, offered: readonly string[], set: (p: Partial<Place>) => Promise<void>): void {
    const { plural, mark } = KIND_INFO[k];
    const p = this.plugin.settings.places[k];
    this.heading(to, `${plural}${mark ? ` ${mark}` : ""}`, "Heading (empty = the same as above) and tag (empty = none).", p.heading, "", offered, (v) => set({ heading: v.trim() === "" ? "" : asHeading(v, "") }))
      .addText((t) => {
        t.setPlaceholder("tag").setValue(p.tag).onChange((v) => void set({ tag: cleanTag(v) }));
        t.inputEl.setAttr("aria-label", `Tag for ${plural.toLowerCase()}`);
        t.inputEl.size = 8;
      });
  }

  /** Typed by hand, with your template's headings offered. Saved when you leave the box, so half a word never becomes a heading. */
  private heading(to: HTMLElement, name: string, desc: string, value: string, empty: string, offered: readonly string[], set: (v: string) => Promise<void>): Setting {
    const row = new Setting(to).setName(name).setDesc(desc);
    const listId = `dl-headings-${name.replace(/\W+/g, "-")}`;
    row.addText((t) => {
      t.setPlaceholder(empty || "Same heading").setValue(value);
      t.inputEl.setAttr("aria-label", `${name}: heading`);
      if (offered.length > 0) {
        const list = row.controlEl.createEl("datalist", { attr: { id: listId } });
        for (const h of offered) list.createEl("option", { value: h });
        t.inputEl.setAttr("list", listId);
      }
      t.inputEl.addEventListener("change", () => {
        const v = t.inputEl.value.trim() === "" ? empty : asHeading(t.inputEl.value, empty);
        t.inputEl.value = v;
        void set(v);
      });
    });
    return row;
  }
}
