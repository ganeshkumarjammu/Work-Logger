import { FuzzySuggestModal, Keymap, Menu, Modal, Notice, setIcon, type App } from "obsidian";
import { clockOf, duration, readSpan } from "../../shared/clock";
import { choices, nextId, timeField, type TimeField } from "../../shared/time-field";
import { stamp } from "./diary";
import type YuktiPlugin from "./main";
import { STATUSES, activeStep, cleanFieldText, openSteps, type Task } from "./model";
import { LATE_MS, runLabel, type FocusRun } from "./focus";
import { formatEst } from "./parse";
import type { Practice } from "./practice-log";
import { noteField, skillFields } from "./ritual-note";
import { OtherTimeModal } from "./time-select";

/** A page for a task with its own note, a tick box for one line in a note. */
export const kindIcon = (t: Task): string => (t.kind === "note" ? "file-text" : "square-check");
export const kindName = (t: Task): string => (t.kind === "note" ? "Task note: it has its own page" : `Checkbox in “${t.sourceName}”`);

/** Type to find any open task, Enter to choose it. */
export class FocusPickerModal extends FuzzySuggestModal<Task> {
  constructor(app: App, private readonly tasks: readonly Task[], private readonly onPick: (t: Task) => void) {
    super(app);
    this.modalEl.addClass("vk-prompt");
    this.setPlaceholder("Focus on which task?");
  }
  override getItems(): Task[] {
    return [...this.tasks];
  }
  override getItemText(t: Task): string {
    return `${t.title} · ${STATUSES[t.status].label} · ${t.kind === "note" ? "task note" : `checkbox in ${t.sourceName}`}${t.project ? ` · ${t.project}` : ""}`;
  }
  override onChooseItem(t: Task): void {
    this.onPick(t);
  }
}

const WHOLE = "";
const NEW = "\u0000new";

export interface StartAnswers {
  task: Task;
  what: string;
  addStep: boolean;
  why: string;
  intention: string;
  threat: string;
  startedAt: number;
  endsAt: number | null;
  remind: number;
}

/** 5, 10, 25, 45 minutes, an hour, no limit, or your own. */
const reminder = (parent: HTMLElement, app: App, now: number, onSet: (minutes: number) => void): void =>
  minuteChoices(parent, app, { label: "Remind me every", usual: [5, 10, 25, 45, 60], none: "No limit", max: 480 }, now, onSet);

/** One tap for the usual lengths, "Other…" for the rest. */
export function minuteChoices(parent: HTMLElement, app: App, o: { label: string; usual: readonly number[]; none?: string; max: number }, now: number, onSet: (minutes: number) => void): void {
  const { usual } = o;
  const box = parent.createDiv();
  const draw = (value: number): void => {
    box.empty();
    const list = value > 0 && !usual.includes(value) ? [...usual, value].sort((a, b) => a - b) : usual;
    choices(box, {
      label: o.label,
      options: [...list.map((m) => ({ value: String(m), label: formatEst(m) })), ...(o.none ? [{ value: "0", label: o.none }] : []), { value: "other", label: "Other…" }],
      value: String(value),
      onChange: (v) => {
        if (v !== "other") {
          onSet(Number(v));
          return;
        }
        draw(value);
        new OtherTimeModal({ app, question: o.label, max: o.max, onSet: (m) => {
          onSet(m);
          draw(m);
        } }).open();
      },
    });
  };
  draw(now);
}

function textField(form: HTMLElement, o: { label: string; placeholder: string; value: string; hint?: string }): { input: HTMLInputElement; error: (m: string) => void } {
  const wrap = form.createEl("label", { cls: "vk-field" });
  wrap.createSpan({ text: o.label });
  const id = nextId("text");
  const input = wrap.createEl("input", { type: "text", attr: { placeholder: o.placeholder, autocomplete: "off", "aria-describedby": `${id}-hint ${id}-err` } });
  input.value = o.value;
  if (o.hint) wrap.createSpan({ cls: "vk-hint", text: o.hint, attr: { id: `${id}-hint` } });
  const err = wrap.createSpan({ cls: "vk-err", attr: { id: `${id}-err`, role: "alert" } });
  return { input, error: (m) => {
    err.setText(m);
    if (m) input.setAttr("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  } };
}

/** Everything a focus needs, on one small screen. Purpose is the only question you can't skip. */
export class StartFocusModal extends Modal {
  private remind: number;

  constructor(private readonly plugin: YuktiPlugin, private task: Task, private readonly onStart: (a: StartAnswers) => Promise<void>) {
    super(plugin.app);
    this.remind = plugin.settings.checkInMinutes;
  }

  override onOpen(): void {
    this.modalEl.addClass("th-focus-modal");
    this.titleEl.setText("Start focus");
    this.draw({ start: clockOf(Date.now()), end: "" });
  }

  override onClose(): void {
    this.contentEl.empty();
  }

  private draw(times: { start: string; end: string }): void {
    const { contentEl, plugin, task } = this;
    const opened = Date.now();
    contentEl.empty();
    const form = contentEl.createEl("form", { cls: "vk-form", attr: { novalidate: "" } });

    const head = form.createDiv({ cls: "vk-box th-pick" });
    setIcon(head.createSpan({ cls: "th-kind", attr: { "aria-label": kindName(task), title: kindName(task) } }), kindIcon(task));
    const name = head.createDiv({ cls: "th-pick-name" });
    const open = name.createEl("button", { cls: "th-pick-title", text: task.title, attr: { type: "button", title: `Open ${task.sourceName}` } });
    open.addEventListener("click", (e: MouseEvent) => {
      this.close();
      void plugin.openTask(task, Keymap.isModEvent(e));
    });
    const from = task.project ?? task.sourceName;
    if (from !== task.title) name.createDiv({ cls: "vk-hint", text: from });
    const change = head.createEl("button", { text: "Change", attr: { type: "button", "aria-label": "Change the task" } });
    change.addEventListener("click", () => plugin.pickTask((t) => {
      this.task = t;
      this.draw({ start: start.value(), end: end.value() });
    }));

    // ---- what
    const steps = openSteps(task.subtasks);
    const plan = form.createDiv({ cls: "vk-box" });
    const whatWrap = plan.createDiv({ cls: "vk-field" });
    const whatId = nextId("what");
    whatWrap.createEl("label", { text: "What will I do?", attr: { for: steps.length > 0 ? whatId : `${whatId}-new` } });
    let choice = NEW;
    const typed = createEl("input", { type: "text", attr: { id: `${whatId}-new`, placeholder: "e.g. Read the first two pages", autocomplete: "off", "aria-label": "What will I do?" } });
    const addWrap = createEl("label", { cls: "vk-check" });
    const add = addWrap.createEl("input", { type: "checkbox" });
    addWrap.createSpan({ text: task.kind === "note" ? "Also add it to the task's steps" : "Also add it as a step under this checkbox" });
    const show = (): void => {
      typed.toggleClass("vk-hidden", choice !== NEW);
      addWrap.toggleClass("vk-hidden", choice !== NEW || typed.value.trim() === "");
    };
    if (steps.length > 0) {
      const sel = whatWrap.createEl("select", { cls: "dropdown", attr: { id: whatId } });
      const group = sel.createEl("optgroup", { attr: { label: "Steps" } });
      for (const s of steps) group.createEl("option", { value: s.name, text: `${"\u00a0\u00a0\u00a0".repeat(s.depth)}${s.node.text}` });
      sel.createEl("option", { value: NEW, text: "Something else…" });
      sel.createEl("option", { value: WHOLE, text: "The whole task" });
      choice = activeStep(task.subtasks)?.name ?? steps[0]?.name ?? NEW;
      sel.value = choice;
      sel.addEventListener("change", () => {
        choice = sel.value;
        show();
        if (choice === NEW) typed.focus();
      });
    }
    whatWrap.append(typed, addWrap);
    typed.addEventListener("input", show);
    show();

    const why = textField(plan, { label: "Purpose: what am I doing this for?", placeholder: "e.g. A year without a plan gets wasted", value: task.why ?? "" });

    const threat = plugin.settings.askDistraction
      ? textField(plan, { label: "What can distract me? Remove it now.", placeholder: "e.g. phone, YouTube", value: "", hint: "Clear the table, put the phone in another room, close what you don't need." })
      : null;

    const when = form.createDiv({ cls: "vk-box" });
    const row = when.createDiv({ cls: "vk-times" });
    const note = createEl("p", { cls: "vk-hint", attr: { "aria-live": "polite" } });
    let submit: HTMLButtonElement | null = null;
    const read = (): ReturnType<typeof readSpan> => readSpan(start.value(), end.value(), Date.now(), { start: opened });
    const explain = (): void => {
      const s = read();
      const past = s.ok && s.end !== null && s.end <= Date.now();
      note.setText(!s.ok ? "" : past && s.end !== null ? `Already finished: ${duration(Math.round((s.end - s.start) / 60_000))}. No timer, it's only saved.`
        : s.end !== null ? `The timer starts, and reminds you at ${clockOf(s.end)}.`
        : Date.now() - s.start > 90_000 ? `Started ${duration(Math.round((Date.now() - s.start) / 60_000))} ago.` : "");
      note.toggleClass("vk-hidden", note.textContent === "");
      submit?.setText(past ? "Save this time" : "Start focus");
    };
    const start: TimeField = timeField(row, { label: "Start", name: "start", value: times.start, onChange: () => explain() });
    const end: TimeField = timeField(row, { label: "End", name: "end", value: times.end, optional: true, onChange: () => explain() });
    when.append(note);
    reminder(when, plugin.app, this.remind, (m) => {
      this.remind = m;
    });

    const more = form.createEl("details", { cls: "vk-more vk-box" });
    more.createEl("summary", { text: "More" });
    const goal = textField(more.createDiv({ cls: "vk-more-body" }), { label: "When this ends, I will have…", placeholder: "e.g. finished the first draft", value: "" });

    const actions = form.createDiv({ cls: "vk-actions" });
    const err = createEl("p", { cls: "vk-err", attr: { role: "alert" } });
    form.insertBefore(err, actions);
    submit = actions.createEl("button", { cls: "mod-cta", text: "Start focus", attr: { type: "submit" } });
    const go = submit;
    explain();

    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      if (go.disabled) return;
      const reason = cleanFieldText(why.input.value);
      why.error(reason ? "" : "Write one reason. If there isn't one, this may not be worth doing.");
      const span = read();
      start.setError(!span.ok && span.field === "start" ? span.message : null);
      end.setError(!span.ok && span.field === "end" ? span.message : null);
      if (!reason) {
        why.input.focus();
        return;
      }
      if (!span.ok) {
        (span.field === "start" ? start : end).input.focus();
        return;
      }
      const own = cleanFieldText(typed.value);
      go.disabled = true;
      this.onStart({
        task, what: choice === NEW ? own : cleanFieldText(choice), addStep: choice === NEW && own !== "" && add.checked, why: reason,
        intention: goal.input.value.trim(), threat: threat?.input.value.trim() ?? "", startedAt: span.start, endsAt: span.end, remind: this.remind,
      })
        .then(() => this.close())
        .catch((x: unknown) => {
          go.disabled = false;
          err.setText(`Could not start: ${x instanceof Error ? x.message : String(x)}`);
        });
    });
    // Purpose already known? Then go straight to what you'll do.
    window.setTimeout(() => (task.why ? (whatWrap.querySelector<HTMLElement>("select, input") ?? why.input) : why.input).focus(), 0);
  }
}

/** A routine needs one answer, and even that is optional: Enter starts the timer. */
export class StartRoutineModal extends Modal {
  constructor(private readonly plugin: YuktiPlugin, private readonly p: Practice) {
    super(plugin.app);
  }

  override onOpen(): void {
    const { plugin, p } = this;
    let remind = plugin.settings.checkInMinutes;
    this.modalEl.addClass("th-focus-modal");
    this.titleEl.setText(`Start: ${p.name}`);
    const form = this.contentEl.createEl("form", { cls: "vk-form", attr: { novalidate: "" } });
    const box = form.createDiv({ cls: "vk-box" });
    const skill = plugin.practice.find(p.name)?.note.skill;
    const last = skill?.scores[skill.scores.length - 1];
    // What you told yourself last time comes first: that's how one session makes the next one better.
    if (skill?.last) box.createEl("p", { cls: "th-checkin-task", text: `${skill.last.fix ? "Do better now" : "Last time you said"}: ${skill.last.words}` });
    if (skill?.test) box.createEl("p", { cls: "vk-hint", text: `${skill.label}: ${skill.test}${last ? ` Last time: ${last.score}` : ""}` });
    const what = textField(box, { label: "What will I do?", placeholder: "e.g. 20 minutes of breathing", value: "", ...(p.why ? { hint: `For: ${p.why}` } : {}) });
    reminder(form.createDiv({ cls: "vk-box" }), plugin.app, remind, (m) => {
      remind = m;
    });
    const err = form.createEl("p", { cls: "vk-err", attr: { role: "alert" } });
    const go = form.createDiv({ cls: "vk-actions" }).createEl("button", { cls: "mod-cta", text: "Start", attr: { type: "submit" } });
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      if (go.disabled) return;
      go.disabled = true;
      plugin.beginPractice(p, cleanFieldText(what.input.value), remind)
        .then(() => this.close())
        .catch((x: unknown) => {
          go.disabled = false;
          err.setText(`Could not start: ${x instanceof Error ? x.message : String(x)}`);
        });
    });
    window.setTimeout(() => what.input.focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}

/** "What did you get done, and when did you stop?" Enter saves it as it stands. */
export class StopModal extends Modal {
  private done = false;

  /** `late`: a check-in was missed, so the end is a guess and you may have worked on. onDone(true) = keep going. */
  constructor(private readonly plugin: YuktiPlugin, private readonly run: FocusRun, private readonly o: { late: boolean; onDone?: (goOn: boolean) => void } = { late: false }) {
    super(plugin.app);
  }

  override onOpen(): void {
    const { contentEl, run, plugin, o } = this;
    const opened = Date.now();
    const missed = run.nextCheckAt !== null && opened - run.nextCheckAt > LATE_MS ? run.nextCheckAt : null;
    const likely = missed ?? opened;
    this.modalEl.addClass("th-focus-modal");
    this.titleEl.setText(missed === null ? "Stop focus" : "When did you really stop?");
    const form = contentEl.createEl("form", { cls: "vk-form", attr: { novalidate: "" } });
    const did = form.createDiv({ cls: "vk-box" });
    did.createEl("p", { cls: "th-checkin-task", text: runLabel(run) });
    if (missed !== null) did.createEl("p", { cls: "vk-hint", text: `The check-in at ${clockOf(missed)} wasn't answered, so the end is set to that time. Change it if you worked longer.` });
    // A routine has its own note, so there's room for more than one line.
    const ritual = run.practice === null ? null : (plugin.practice.book.practices.find((p) => p.name === run.practice) ?? null);
    const got = textField(did, { label: run.what ? "What did you get done?" : "What did you work on?", placeholder: "Optional, but it's what you'll read later", value: "" });
    const skill = ritual ? skillFields(did, plugin.practice.find(ritual.name)?.note.skill ?? null) : null;
    const note = ritual ? noteField(did, "Anything to note?", "Optional. It's kept in this routine's own note") : null;
    const when = form.createDiv({ cls: "vk-box" });
    const row = when.createDiv({ cls: "vk-times" });
    const total = createEl("p", { cls: "vk-hint", attr: { "aria-live": "polite" } });
    const read = (): ReturnType<typeof readSpan> => readSpan(start.value(), end.value(), Date.now(), { start: run.startedAt, end: likely });
    const explain = (): void => {
      const s = read();
      total.setText(s.ok && s.end !== null && s.end <= Date.now() + 60_000 ? `${duration(Math.max(0, Math.round((s.end - s.start) / 60_000)))}${run.banked > 0 ? `, and ${duration(run.banked)} before that` : ""}` : "");
    };
    const start: TimeField = timeField(row, { label: "Start", name: "start", value: clockOf(run.startedAt), onChange: () => explain() });
    const end: TimeField = timeField(row, { label: "End", name: "end", value: clockOf(likely), onChange: () => explain() });
    when.append(total);
    explain();
    const actions = form.createDiv({ cls: "vk-actions" });
    if (o.late) actions.createEl("button", { text: "I worked until now, keep going", attr: { type: "button" } }).addEventListener("click", () => this.finish(true));
    else actions.createEl("button", { text: "Keep going", attr: { type: "button" } }).addEventListener("click", () => this.finish(true));
    actions.createEl("button", { cls: "mod-cta", text: "Stop and save", attr: { type: "submit" } });
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      const span = read();
      const wrong = !span.ok ? span : span.end === null ? { field: "end" as const, message: "Write when you stopped." } : span.end > Date.now() + 60_000 ? { field: "end" as const, message: "That's before the start, or still in the future." } : null;
      start.setError(wrong?.field === "start" ? wrong.message : null);
      end.setError(wrong?.field === "end" ? wrong.message : null);
      if (wrong || !span.ok) {
        (wrong?.field === "start" ? start : end).input.focus();
        return;
      }
      if (plugin.focus.run?.startedAt === run.startedAt) {
        const said = cleanFieldText(got.input.value);
        const minutes = plugin.focus.stop({ startedAt: span.start, endedAt: span.end, ...(run.what ? { got: said } : { what: said }) });
        void plugin.cheerStop(run.what ? run : { ...run, what: said }, run.banked + minutes);
        const words = skill?.words(note?.value ?? "") ?? "";
        // If it can't be saved, the words stay on screen to copy.
        if (ritual && words) void plugin.ritualNotes.write(ritual, stamp(span.start).slice(0, 10), words).catch((e2: unknown) => new Notice(`Could not save your note (${e2 instanceof Error ? e2.message : String(e2)}). You wrote:\n${words}`, 0));
      }
      this.finish(false);
    });
    window.setTimeout(() => got.input.focus(), 0);
  }

  private finish(goOn: boolean): void {
    this.done = true;
    this.close();
    this.o.onDone?.(goOn);
  }

  override onClose(): void {
    this.contentEl.empty();
    if (this.done) return;
    // Closed without answering. After a missed check-in, count the smaller number; otherwise nothing was decided, so it goes on.
    if (this.o.late) this.plugin.focus.stop();
    this.o.onDone?.(!this.o.late);
  }
}

/** Puts the running focus right: when it began, what it is, how often to remind. */
export class CorrectModal extends Modal {
  constructor(private readonly plugin: YuktiPlugin, private readonly run: FocusRun) {
    super(plugin.app);
  }

  override onOpen(): void {
    const { run, plugin } = this;
    this.modalEl.addClass("th-focus-modal");
    this.titleEl.setText("Correct this focus");
    const form = this.contentEl.createEl("form", { cls: "vk-form", attr: { novalidate: "" } });
    let remind = run.remind;
    const what = textField(form.createDiv({ cls: "vk-box" }), { label: "What I'm doing", placeholder: "The whole task", value: run.what });
    const when = form.createDiv({ cls: "vk-box" });
    const start = timeField(when, { label: "Started at", name: "start", value: clockOf(run.startedAt) });
    reminder(when, plugin.app, remind, (m) => {
      remind = m;
    });
    form.createDiv({ cls: "vk-actions" }).createEl("button", { cls: "mod-cta", text: "Save", attr: { type: "submit" } });
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      const span = readSpan(start.value(), "", Date.now(), { start: run.startedAt });
      if (!span.ok) {
        start.setError(span.message);
        start.input.focus();
        return;
      }
      plugin.focus.correct({ startedAt: span.start, what: cleanFieldText(what.input.value), remind });
      this.close();
    });
    window.setTimeout(() => start.input.focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}

class WhatModal extends Modal {
  constructor(app: App, private readonly onSet: (what: string) => void) {
    super(app);
  }
  override onOpen(): void {
    this.titleEl.setText("What are you doing now?");
    const form = this.contentEl.createEl("form", { cls: "vk-form" });
    const what = textField(form.createDiv({ cls: "vk-box" }), { label: "From now on", placeholder: "e.g. Fix the table on page 2", value: "" });
    form.createDiv({ cls: "vk-actions" }).createEl("button", { cls: "mod-cta", text: "Change", attr: { type: "submit" } });
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      const said = cleanFieldText(what.input.value);
      if (!said) {
        what.error("Write a few words.");
        what.input.focus();
        return;
      }
      this.close();
      this.onSet(said);
    });
    window.setTimeout(() => what.input.focus(), 0);
  }
  override onClose(): void {
    this.contentEl.empty();
  }
}

/** Another step of the same task, from now on. */
export function openStepMenu(plugin: YuktiPlugin, at: HTMLElement): void {
  const run = plugin.focus.run;
  if (!run) return;
  const task = plugin.focusedTask();
  const menu = new Menu();
  for (const s of task ? openSteps(task.subtasks) : []) {
    menu.addItem((i) => i.setTitle(`${"\u2003".repeat(s.depth)}${s.node.text}`).setChecked(cleanFieldText(s.name) === run.what).onClick(() => void plugin.goToStep(cleanFieldText(s.name))));
  }
  menu.addSeparator();
  menu.addItem((i) => i.setTitle("Something else…").setIcon("pencil").onClick(() => new WhatModal(plugin.app, (w) => void plugin.goToStep(w)).open()));
  const r = at.getBoundingClientRect();
  menu.showAtPosition({ x: r.left, y: r.bottom });
}
