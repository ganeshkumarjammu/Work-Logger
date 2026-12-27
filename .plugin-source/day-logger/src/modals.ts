import { FuzzySuggestModal, Modal, Platform, setIcon, type App, type FuzzyMatch } from "obsidian";
import { clockOf, duration, readSpan } from "../../shared/clock";
import { choices, nextId, timeField, type TimeField } from "../../shared/time-field";
import { KINDS, KIND_INFO, type Kind, type SaveTo, type Session, type Target } from "./data";
import type { Choice } from "./notes";

interface TextBox {
  input: HTMLInputElement | HTMLTextAreaElement;
  label: HTMLElement;
  error: (m: string) => void;
}

function textBox(form: HTMLElement, o: { label: string; name: string; placeholder?: string; value?: string; lines?: number }): TextBox {
  const wrap = form.createDiv({ cls: "vk-field" });
  const id = nextId(o.name);
  const label = wrap.createEl("label", { text: o.label, attr: { for: id } });
  const attr = { id, name: o.name, autocomplete: "off", placeholder: o.placeholder ?? "", "aria-describedby": `${id}-err` };
  const input = o.lines ? wrap.createEl("textarea", { attr: { ...attr, rows: String(o.lines) } }) : wrap.createEl("input", { type: "text", attr });
  input.value = o.value ?? "";
  const err = wrap.createEl("p", { cls: "vk-err", attr: { id: `${id}-err`, role: "alert" } });
  return {
    input,
    label,
    error: (m) => {
      err.setText(m);
      if (m) input.setAttr("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    },
  };
}

export class PickModal extends FuzzySuggestModal<Choice> {
  constructor(app: App, private readonly items: readonly Choice[], private readonly onPick: (t: Target) => void) {
    super(app);
    this.modalEl.addClass("vk-prompt");
    this.setPlaceholder("Which task, project or note?");
  }
  override getItems(): Choice[] {
    return [...this.items];
  }
  override getItemText(c: Choice): string {
    return `${c.target.title} ${c.about}`;
  }
  override renderSuggestion(match: FuzzyMatch<Choice>, el: HTMLElement): void {
    const { target, about, icon } = match.item;
    el.addClass("dl-choice");
    setIcon(el.createSpan({ cls: "dl-choice-icon", attr: { "aria-hidden": "true" } }), icon);
    const words = el.createDiv();
    words.createDiv({ text: target.title });
    words.createEl("small", { cls: "vk-hint", text: about });
  }
  override onChooseItem(c: Choice): void {
    this.onPick(c.target);
  }
}

export interface Where {
  target: Target | null;
  saveTo: SaveTo;
}

export interface Deps {
  target: Target | null;
  saveTo: SaveTo;
  choose: (onPick: (t: Target) => void) => void;
}

/** "Task or project", and where the line is saved once one is chosen. */
class WhereField {
  private target: Target | null;
  private saveTo: SaveTo;
  private readonly name: HTMLElement;
  private readonly clear: HTMLButtonElement;
  private readonly save: HTMLElement;

  constructor(parent: HTMLElement, deps: Deps, private readonly onChange: () => void = () => undefined) {
    this.target = deps.target;
    this.saveTo = deps.saveTo;
    const wrap = parent.createDiv({ cls: "vk-field", attr: { role: "group", "aria-label": "Task or project" } });
    wrap.createSpan({ text: "Task or project" });
    const row = wrap.createDiv({ cls: "dl-where" });
    this.name = row.createSpan({ cls: "dl-where-name", attr: { "aria-live": "polite" } });
    this.clear = row.createEl("button", { text: "Clear", cls: "vk-text-btn", attr: { type: "button", "aria-label": "No task or project" } });
    const pick = row.createEl("button", { text: "Choose…", attr: { type: "button" } });
    pick.addEventListener("click", () => deps.choose((t) => this.set(t)));
    this.clear.addEventListener("click", () => {
      this.set(null);
      pick.focus();
    });
    this.save = parent.createDiv();
    choices(this.save, {
      label: "Write it in",
      options: [{ value: "both", label: "Both notes" }, { value: "daily", label: "Daily note" }, { value: "task", label: "Task note" }],
      value: this.saveTo,
      onChange: (v) => {
        this.saveTo = v;
        this.onChange();
      },
    });
    this.paint();
  }

  set(t: Target | null): void {
    this.target = t;
    this.paint();
    this.onChange();
  }

  private paint(): void {
    this.name.setText(this.target?.title ?? "None");
    this.name.toggleClass("is-empty", this.target === null);
    this.clear.toggleClass("vk-hidden", this.target === null);
    // A checkbox has no note of its own to write in, so there's nothing to choose.
    this.save.toggleClass("vk-hidden", this.target === null || !this.target.own);
  }

  /** "Worklogger, both notes" */
  get inWords(): string {
    const { target, saveTo } = this;
    if (target === null) return "daily note";
    return `${target.title}, ${!target.own || saveTo === "daily" ? "daily note" : saveTo === "task" ? "task note" : "both notes"}`;
  }

  get value(): Where {
    return { target: this.target, saveTo: this.saveTo };
  }
}

/** A form that saves once, says what went wrong, and lets you try again. Ctrl+Enter also saves. */
abstract class FormModal extends Modal {
  protected form!: HTMLFormElement;

  protected abstract build(form: HTMLFormElement): void;
  /** null = saved. Otherwise what's wrong, or "" when the field itself says so. */
  protected abstract save(): Promise<string | null>;

  protected finish(title: string, button: string, more: (row: HTMLElement) => void = () => undefined): void {
    this.modalEl.addClass("dl-modal");
    this.titleEl.setText(title);
    const form = this.contentEl.createEl("form", { cls: "vk-form", attr: { novalidate: "" } });
    this.form = form;
    this.build(form);
    const err = form.createEl("p", { cls: "vk-err", attr: { role: "alert" } });
    const row = form.createDiv({ cls: "vk-actions" });
    more(row);
    const go = row.createEl("button", { cls: "mod-cta", text: button, attr: { type: "submit" } });
    let busy = false;
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      go.disabled = true;
      err.setText("");
      this.save()
        .then((m) => {
          if (m === null) this.close();
          else err.setText(m);
        })
        .catch((x: unknown) => err.setText(`Could not save: ${x instanceof Error ? x.message : String(x)}`))
        .finally(() => {
          busy = false;
          go.disabled = false;
        });
    });
    form.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
    window.setTimeout(() => form.querySelector<HTMLElement>("textarea, input[type=text]")?.focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}

export interface LogInput extends Where {
  kind: Kind;
  text: string;
  at: Date;
  until: Date | null;
  /** Ready-made lines under it: why, details. */
  below?: string;
}

const LENGTHS = [10, 25, 45, 60] as const;

/** A task is something still to do, so it isn't a line in the log: it needs only its words. */
type LogKind = Kind | "task";
const TASK = { label: "Task", ask: "What needs doing?" };

export class LogModal extends FormModal {
  private what!: TextBox;
  private start!: TimeField;
  private end!: TimeField;
  private where!: WhereField;
  private more!: HTMLDetailsElement;
  private says!: HTMLElement;
  private hint: HTMLElement | null = null;
  /** The usual task is only offered for activities: an idea is rarely about what you did last. */
  private aside: Target | null = null;
  /** Did you set the start yourself? Then a length counts from there. */
  private startSet = false;
  private readonly opened = Date.now();

  constructor(app: App, private kind: LogKind, private readonly deps: Deps, private readonly onSave: (i: LogInput) => Promise<void>, private readonly tasks: { inbox: string; add: (text: string) => Promise<void> } | null) {
    super(app);
  }

  override onOpen(): void {
    this.modalEl.addClass("dl-log");
    this.finish("Log", "Save");
    // When and where, beside the button.
    this.form.querySelector(".vk-actions")?.prepend(...[this.hint, this.more].filter((el) => el !== null));
    this.paint();
  }

  protected build(form: HTMLFormElement): void {
    choices<LogKind>(form, { label: "What is it?", hideLabel: true, options: [...KINDS.map((k) => ({ value: k, label: KIND_INFO[k].label })), ...(this.tasks ? [{ value: "task" as const, label: TASK.label }] : [])], value: this.kind, onChange: (k) => this.show(k) });
    const first = form.createDiv({ cls: "vk-box" });
    this.what = textBox(first, { label: "", name: "text", lines: 2 });
    this.what.label.addClass("vk-sr");
    if (this.tasks) this.hint = form.createEl("p", { cls: "vk-hint dl-task-hint", text: `Goes to ${this.tasks.inbox}. It isn't written in the log.` });

    const long = first.createDiv({ cls: "vk-field dl-long", attr: { role: "group", "aria-label": "How long did it take?" } });
    const row = long.createDiv({ cls: "dl-lengths" });
    row.createSpan({ cls: "vk-hint", text: "Took" });
    for (const m of LENGTHS) row.createEl("button", { text: m === 60 ? "1h" : `${m}m`, attr: { type: "button" } }).addEventListener("click", () => this.took(m));

    // Closed: it says when, how long and where, and opens only to change that.
    this.more = form.createEl("details", { cls: "vk-more vk-box dl-log-only" });
    this.says = this.more.createEl("summary").createSpan({ attr: { "aria-live": "polite" } });
    const body = this.more.createDiv({ cls: "vk-more-body" });
    const times = body.createDiv({ cls: "vk-times" });
    this.start = timeField(times, { label: "Start", name: "start", value: clockOf(this.opened), onChange: () => {
      this.startSet = true;
      this.say();
    } });
    this.end = timeField(times, { label: "End", name: "end", value: "", optional: true, onChange: () => this.say() });
    this.where = new WhereField(body, { ...this.deps, target: this.kind === "activity" ? this.deps.target : null }, () => this.say());
    this.aside = this.kind === "activity" ? null : this.deps.target;
    this.paint();
  }

  /** "10:05-10:15 · 10 min · daily note" */
  private say(): void {
    if (!this.where) return;
    const s = this.span();
    const when = !s.ok ? ["Check the time"] : [s.end === null ? clockOf(s.start) : `${clockOf(s.start)}-${clockOf(s.end)}`, ...(s.end === null ? [] : [duration(Math.round((s.end - s.start) / 60_000))])];
    this.says.setText([...when, this.where.inWords].join(" · "));
  }

  private span(): ReturnType<typeof readSpan> {
    return readSpan(this.start.value(), this.kind === "activity" ? this.end.value() : "", Date.now(), { start: this.opened });
  }

  /** From the start you set, or else up to now. */
  private took(minutes: number): void {
    const s = this.span();
    const from = this.startSet && s.ok ? s.start : Date.now() - minutes * 60_000;
    this.start.set(clockOf(from));
    this.end.set(clockOf(from + minutes * 60_000));
  }

  private show(k: LogKind): void {
    const swap = (k === "activity") !== (this.kind === "activity");
    this.kind = k;
    if (swap) {
      const now = this.where.value.target;
      this.where.set(this.aside);
      this.aside = now;
    }
    this.paint();
    this.what.input.focus();
  }

  private paint(): void {
    const act = this.kind === "activity";
    const info = this.kind === "task" ? TASK : KIND_INFO[this.kind];
    this.what.label.setText(info.ask);
    this.what.input.placeholder = info.ask;
    this.form.toggleClass("is-task", this.kind === "task");
    this.form.querySelector("button[type=submit]")?.setText(this.kind === "task" ? "Add task" : "Save");
    this.form.toggleClass("is-note", !act);
    this.start.input.closest(".vk-time")?.querySelector("label")?.setText(act ? "Start" : "Time");
    this.say();
  }

  protected async save(): Promise<string | null> {
    const text = this.what.input.value.trim();
    this.what.error(text ? "" : "Write a few words.");
    if (this.kind === "task") {
      if (text) await this.tasks?.add(text);
      else this.what.input.focus();
      return text ? null : "";
    }
    const s = this.span();
    this.start.setError(!s.ok && s.field === "start" ? s.message : null);
    this.end.setError(!s.ok && s.field === "end" ? s.message : null);
    if (!text) {
      this.what.input.focus();
      return "";
    }
    if (!s.ok) {
      this.more.open = true;
      (s.field === "start" ? this.start : this.end).input.focus();
      return "";
    }
    if (s.end !== null && s.end > Date.now() + 60_000) {
      this.more.open = true;
      this.end.setError("That hasn't happened yet. To time it, use the timer.");
      this.end.input.focus();
      return "";
    }
    await this.onSave({ kind: this.kind, text, at: new Date(s.start), until: s.end === null ? null : new Date(s.end), ...this.where.value });
    return null;
  }
}

function reminder(form: HTMLElement, value: number, onSet: (m: number) => void): void {
  const usual = [5, 10, 25, 45, 60];
  const all = value > 0 && !usual.includes(value) ? [...usual, value].sort((a, b) => a - b) : usual;
  choices(form, {
    label: "Remind me after",
    options: [...all.map((m) => ({ value: String(m), label: m === 60 ? "1h" : m > 60 ? duration(m) : `${m}m` })), { value: "0", label: "Off" }],
    value: String(value),
    onChange: (v) => onSet(Number(v)),
  });
}

export interface StartInput extends Where {
  title: string;
  why: string;
  details: string;
  startedAt: Date;
  /** Already over: saved without a timer. Still to come: the reminder rings then. */
  endsAt: Date | null;
  remind: number;
}

export class StartModal extends FormModal {
  private title!: TextBox;
  private why!: TextBox;
  private details!: TextBox;
  private start!: TimeField;
  private note!: HTMLElement;
  private end!: TimeField;
  private where!: WhereField;
  private readonly opened = Date.now();

  constructor(app: App, private readonly deps: Deps, private remind: number, private readonly onStart: (i: StartInput) => Promise<void>) {
    super(app);
  }

  override onOpen(): void {
    this.finish("Start the timer", "Start");
    this.explain();
  }

  protected build(form: HTMLFormElement): void {
    // Always empty: the task says what it belongs to, this says what you do now.
    const what = form.createDiv({ cls: "vk-box" });
    this.title = textBox(what, { label: "What are you doing?", name: "title", placeholder: "e.g. Team meeting" });
    this.why = textBox(what, { label: "What's the purpose?", name: "why", placeholder: "Optional, e.g. Agree on the dates" });
    const when = form.createDiv({ cls: "vk-box" });
    const times = when.createDiv({ cls: "vk-times" });
    this.start = timeField(times, { label: "Start", name: "start", value: clockOf(this.opened), onChange: () => this.explain() });
    this.end = timeField(times, { label: "End", name: "end", value: "", optional: true, onChange: () => this.explain() });
    this.note = when.createEl("p", { cls: "vk-hint vk-hidden", attr: { "aria-live": "polite" } });
    reminder(when, this.remind, (m) => {
      this.remind = m;
    });
    const more = form.createEl("details", { cls: "vk-more vk-box" });
    more.open = this.deps.target !== null;
    // Closed, it still says where the time will be written.
    const says = more.createEl("summary").createSpan({ attr: { "aria-live": "polite" } });
    const say = (): void => says.setText(`Saves in: ${this.where.inWords}${this.where.value.target ? "" : " · add a task or notes"}`);
    const body = more.createDiv({ cls: "vk-more-body" });
    this.where = new WhereField(body, this.deps, say);
    say();
    this.details = textBox(body, { label: "Notes", name: "details", placeholder: "Optional", lines: 2 });
    window.setTimeout(() => this.title.input.focus(), 0);
  }

  private span(): ReturnType<typeof readSpan> {
    return readSpan(this.start.value(), this.end.value(), Date.now(), { start: this.opened });
  }

  /** Says what the times will do before you press the button. */
  private explain(): void {
    const s = this.span();
    const past = s.ok && s.end !== null && s.end <= Date.now();
    this.note.setText(!s.ok || s.end === null ? "" : past ? `Already finished: ${duration(Math.round((s.end - s.start) / 60_000))}. No timer, it's only saved.` : `The timer starts, and reminds you at ${clockOf(s.end)}.`);
    this.note.toggleClass("vk-hidden", this.note.textContent === "");
    this.form.querySelector("button[type=submit]")?.setText(past ? "Save this time" : "Start");
  }

  protected async save(): Promise<string | null> {
    const title = this.title.input.value.trim();
    this.title.error(title ? "" : "Write what you're doing.");
    const s = this.span();
    this.start.setError(!s.ok && s.field === "start" ? s.message : null);
    this.end.setError(!s.ok && s.field === "end" ? s.message : null);
    if (!title || !s.ok) {
      (!title ? this.title : !s.ok && s.field === "end" ? this.end : this.start).input.focus();
      return "";
    }
    await this.onStart({ title, why: this.why.input.value.trim(), details: this.details.input.value.trim(), startedAt: new Date(s.start), endsAt: s.end === null ? null : new Date(s.end), remind: this.remind, ...this.where.value });
    return null;
  }
}

/** Start, end and what came of it. Enter saves it as it stands. */
export class StopModal extends FormModal {
  private outcome!: TextBox;
  private start!: TimeField;
  private end!: TimeField;
  private readonly likely: number;

  /** `missed`: a reminder nobody answered, so the end is probably around then. */
  constructor(app: App, private readonly s: Session, private readonly missed: number | null, private readonly o: { onStop: (start: Date, end: Date, outcome: string) => Promise<void>; onChangeTask: () => void }) {
    super(app);
    this.likely = missed ?? Date.now();
  }

  override onOpen(): void {
    this.finish(this.missed === null ? "Stop the timer" : "When did you really stop?", "Stop and save", (row) => {
      row.createEl("button", { text: "Change task…", attr: { type: "button" } }).addEventListener("click", () => {
        this.close();
        this.o.onChangeTask();
      });
      row.createEl("button", { text: "Keep going", attr: { type: "button" } }).addEventListener("click", () => this.close());
    });
  }

  protected build(form: HTMLFormElement): void {
    const did = form.createDiv({ cls: "vk-box" });
    did.createEl("p", { cls: "dl-what", text: this.s.title });
    if (this.missed !== null) did.createEl("p", { cls: "vk-hint", text: `The reminder at ${clockOf(this.missed)} wasn't answered, so the end is set to that time. Change it if you went on longer.` });
    this.outcome = textBox(did, { label: "What came of it?", name: "outcome", placeholder: "Optional", lines: Platform.isPhone ? 1 : 2 });
    const when = form.createDiv({ cls: "vk-box" });
    const row = when.createDiv({ cls: "vk-times" });
    const total = when.createEl("p", { cls: "vk-hint", attr: { "aria-live": "polite" } });
    const explain = (): void => {
      const x = this.span();
      total.setText(x.ok && x.end !== null && x.end <= Date.now() + 60_000 ? `${duration(Math.round((x.end - x.start) / 60_000))}${this.s.banked > 0 ? `, and ${duration(this.s.banked)} before that` : ""}` : "");
    };
    this.start = timeField(row, { label: "Start", name: "start", value: clockOf(Date.parse(this.s.startedAt)), onChange: () => explain() });
    this.end = timeField(row, { label: "End", name: "end", value: clockOf(this.likely), onChange: () => explain() });
    explain();
  }

  private span(): ReturnType<typeof readSpan> {
    return readSpan(this.start.value(), this.end.value(), Date.now(), { start: Date.parse(this.s.startedAt), end: this.likely });
  }

  protected async save(): Promise<string | null> {
    const x = this.span();
    const wrong = !x.ok ? x : x.end === null ? { field: "end" as const, message: "Write when you stopped." } : x.end > Date.now() + 60_000 ? { field: "end" as const, message: "That's before the start, or still in the future." } : null;
    this.start.setError(wrong?.field === "start" ? wrong.message : null);
    this.end.setError(wrong?.field === "end" ? wrong.message : null);
    if (wrong || !x.ok || x.end === null) {
      (wrong?.field === "start" ? this.start : this.end).input.focus();
      return "";
    }
    await this.o.onStop(new Date(x.start), new Date(x.end), this.outcome.input.value.trim());
    return null;
  }
}

/** Puts the running timer right. */
export class CorrectModal extends FormModal {
  private title!: TextBox;
  private start!: TimeField;
  private remind: number;

  constructor(app: App, private readonly s: Session, private readonly onSet: (to: { title: string; startedAt: Date; remind: number }) => Promise<void>) {
    super(app);
    this.remind = s.remind;
  }

  override onOpen(): void {
    this.finish("Correct the timer", "Save");
  }

  protected build(form: HTMLFormElement): void {
    this.title = textBox(form.createDiv({ cls: "vk-box" }), { label: "What I'm doing", name: "title", value: this.s.title });
    const when = form.createDiv({ cls: "vk-box" });
    this.start = timeField(when, { label: "Started at", name: "start", value: clockOf(Date.parse(this.s.startedAt)) });
    reminder(when, this.remind, (m) => {
      this.remind = m;
    });
  }

  protected async save(): Promise<string | null> {
    const title = this.title.input.value.trim();
    this.title.error(title ? "" : "Write what you're doing.");
    const x = readSpan(this.start.value(), "", Date.now(), { start: Date.parse(this.s.startedAt) });
    this.start.setError(x.ok ? null : x.message);
    if (!title || !x.ok) return "";
    await this.onSet({ title, startedAt: new Date(x.start), remind: this.remind });
    return null;
  }
}

/** "Still doing this?" Closing it means yes. */
export class RemindModal extends Modal {
  private answered = false;

  constructor(app: App, private readonly s: Session, private readonly onAnswer: (still: boolean) => void) {
    super(app);
  }

  override onOpen(): void {
    this.modalEl.addClass("dl-modal");
    this.titleEl.setText("Still doing this?");
    const box = this.contentEl.createDiv({ cls: "vk-form" });
    box.createDiv({ cls: "vk-box" }).createEl("p", { cls: "dl-what", text: this.s.title });
    const row = box.createDiv({ cls: "vk-actions" });
    const answer = (still: boolean): void => {
      this.answered = true;
      this.close();
      this.onAnswer(still);
    };
    row.createEl("button", { text: "Stop…", attr: { type: "button" } }).addEventListener("click", () => answer(false));
    const yes = row.createEl("button", { cls: "mod-cta", text: "Yes, keep going", attr: { type: "button" } });
    yes.addEventListener("click", () => answer(true));
    window.setTimeout(() => yes.focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
    if (!this.answered) this.onAnswer(true);
  }
}
