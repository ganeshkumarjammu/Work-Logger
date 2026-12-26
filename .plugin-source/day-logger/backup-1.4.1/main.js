"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => FocusLoggerPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian5 = require("obsidian");

// src/types.ts
var DEFAULT_SETTINGS = {
  dailyHeading: "## Log",
  taskHeading: "## Time log",
  syncTaskNotesTimeEntries: true,
  taskFolder: "",
  dailyFolder: "",
  /** Moment format for the daily note's file name. "" = use the daily notes plugin's format. */
  dailyFormat: "",
  /** Task file attached last time; pre-filled in every dialog until cleared. "" = none. */
  lastTaskPath: "",
  /** Where entries go: "both" (daily + task), "task" (task only) or "daily" (daily only). */
  saveTo: "both",
  /** Floating timer pill on phones, where Obsidian hides the status bar. */
  mobileTimer: true,
  /** How each part of a logged line is marked up, so time, text and duration read apart. */
  timeStyle: "code",
  textStyle: "bold",
  durationStyle: "italic",
  /** Typed-by-hand line format with {time} {text} {duration} {task}. "" = use the styles above. */
  customFormat: ""
};
var SAVE_TO_VALUES = ["both", "task", "daily"];
var PART_STYLES = {
  plain: "Plain",
  bold: "Bold",
  italic: "Italic",
  code: "Code box",
  highlight: "Highlight"
};
var isPartStyle = (x) => typeof x === "string" && Object.prototype.hasOwnProperty.call(PART_STYLES, x);
/** Wrap one part of a log line in the chosen Markdown style. */
function styled(style, s) {
  if (!s) return s;
  switch (style) {
    case "plain":
      return s;
    case "bold":
      return `**${s}**`;
    case "italic":
      return `_${s}_`;
    case "code":
      return `\`${s.replace(/`/g, "'")}\``;
    case "highlight":
      return `==${s}==`;
    default:
      return assertNever(style);
  }
}
/**
 * One log line from its parts. A custom format (e.g. "`{time}` **{text}** _{duration}_ ({task})")
 * wins over the per-part styles. Empty parts vanish along with their wrappers.
 */
function formatLine(settings, parts) {
  const custom = settings.customFormat.trim();
  let body;
  if (custom) {
    body = custom.replace(/\{(time|text|duration|task)\}/g, (_m, k) => parts[k] ?? "").replace(/\(\s*\)|\[\s*\]|``|\*\*\*\*|(?<![\w])__(?![\w])|====/g, "").replace(/[ \t]{2,}/g, " ").trim();
    if (!/^[-*+]\s/.test(body)) body = `- ${body}`;
  } else {
    const dur = parts.duration ? ` ${styled(settings.durationStyle, parts.duration)}` : "";
    const task = parts.task ? ` (${parts.task})` : "";
    body = `- ${styled(settings.timeStyle, parts.time)} ${parts.running ? "▶ " : ""}${styled(settings.textStyle, parts.text)}${dur}${task}`;
  }
  return body;
}
function assertNever(x) {
  throw new Error(`Unhandled: ${JSON.stringify(x)}`);
}

// src/guards.ts
function isRecord(x) {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}
function str(x, fallback) {
  return typeof x === "string" ? x : fallback;
}
function bool(x, fallback) {
  return typeof x === "boolean" ? x : fallback;
}
function isIsoDate(x) {
  return typeof x === "string" && !Number.isNaN(Date.parse(x));
}
function parseSettings(raw) {
  const r = isRecord(raw) ? raw : {};
  const heading = (x, fallback) => {
    const s = str(x, fallback).trim();
    return s.length > 0 ? s : fallback;
  };
  return {
    dailyHeading: heading(r["dailyHeading"], DEFAULT_SETTINGS.dailyHeading),
    taskHeading: heading(r["taskHeading"], DEFAULT_SETTINGS.taskHeading),
    syncTaskNotesTimeEntries: bool(r["syncTaskNotesTimeEntries"], DEFAULT_SETTINGS.syncTaskNotesTimeEntries),
    taskFolder: str(r["taskFolder"], DEFAULT_SETTINGS.taskFolder).trim(),
    dailyFolder: str(r["dailyFolder"], DEFAULT_SETTINGS.dailyFolder).trim(),
    dailyFormat: str(r["dailyFormat"], DEFAULT_SETTINGS.dailyFormat).trim(),
    lastTaskPath: str(r["lastTaskPath"], DEFAULT_SETTINGS.lastTaskPath).trim(),
    saveTo: SAVE_TO_VALUES.includes(r["saveTo"]) ? r["saveTo"] : DEFAULT_SETTINGS.saveTo,
    mobileTimer: bool(r["mobileTimer"], DEFAULT_SETTINGS.mobileTimer),
    timeStyle: isPartStyle(r["timeStyle"]) ? r["timeStyle"] : DEFAULT_SETTINGS.timeStyle,
    textStyle: isPartStyle(r["textStyle"]) ? r["textStyle"] : DEFAULT_SETTINGS.textStyle,
    durationStyle: isPartStyle(r["durationStyle"]) ? r["durationStyle"] : DEFAULT_SETTINGS.durationStyle,
    customFormat: str(r["customFormat"], DEFAULT_SETTINGS.customFormat)
  };
}
function parseSession(raw) {
  if (!isRecord(raw)) return null;
  const { title, startedAt, segmentStartedAt, taskPath, visited } = raw;
  if (typeof title !== "string" || !isIsoDate(startedAt)) return null;
  const task = typeof taskPath === "string" && taskPath.length > 0 && raw["logToTask"] !== false ? taskPath : null;
  const optional = (x) => typeof x === "string" && x.length > 0 ? x : null;
  return {
    title,
    details: str(raw["details"], ""),
    startedAt,
    segmentStartedAt: isIsoDate(segmentStartedAt) ? segmentStartedAt : startedAt,
    taskPath: task,
    logToDaily: raw["logToDaily"] !== false || task === null,
    visited: Array.isArray(visited) ? visited.filter((v) => typeof v === "string") : task ? [task] : [],
    dailyPath: optional(raw["dailyPath"]),
    dailyLine: optional(raw["dailyLine"]),
    taskLine: optional(raw["taskLine"])
  };
}
function parsePluginData(raw) {
  const r = isRecord(raw) ? raw : {};
  return {
    settings: parseSettings(r["settings"]),
    session: parseSession(r["session"])
  };
}

// src/modals.ts
var import_obsidian2 = require("obsidian");

// src/time.ts
var import_obsidian = require("obsidian");
function clock(d) {
  return (0, import_obsidian.moment)(d).format("HH:mm");
}
function stamp(d) {
  return (0, import_obsidian.moment)(d).format("YYYY-MM-DD HH:mm");
}
function minutesBetween(from, to) {
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 6e4));
}
function formatDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m} min`;
}
function elapsed(from, now) {
  const total = minutesBetween(from, now);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
/** "1:05:09" — the live clock in the Stop dialog. */
function elapsedSeconds(from, now) {
  const s = Math.max(0, Math.floor((now.getTime() - from.getTime()) / 1e3));
  const p = (n) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${p(Math.floor(s % 3600 / 60))}:${p(s % 60)}`;
}
function atTimeOf(base, hhmm) {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  const d = new Date(base);
  d.setHours(h, min, 0, 0);
  return d;
}
function oneLine(text) {
  return text.trim().replace(/\s*\n\s*/g, " ");
}

// src/modals.ts
var keyHint = (text) => import_obsidian2.Platform.isDesktop ? text : void 0;
var uid = 0;
var nextId = (base) => `focus-logger-${base}-${++uid}`;
function textField(parent, opts) {
  const wrap = parent.createDiv({ cls: "focus-logger-field" });
  const id = nextId("input");
  const errId = `${id}-error`;
  const hintId = `${id}-hint`;
  wrap.createEl("label", { text: opts.label, attr: { for: id } });
  const input = opts.multiline ? wrap.createEl("textarea", { attr: { id, name: opts.name, rows: "3", autocomplete: "off" } }) : wrap.createEl("input", { type: "text", attr: { id, name: opts.name, autocomplete: "off" } });
  input.value = opts.value ?? "";
  if (opts.placeholder) input.placeholder = opts.placeholder;
  const describedBy = [];
  if (opts.hint) {
    wrap.createEl("p", { cls: "focus-logger-hint", text: opts.hint, attr: { id: hintId } });
    describedBy.push(hintId);
  }
  const err = wrap.createEl("p", { cls: "focus-logger-error", attr: { id: errId, "aria-live": "polite" } });
  describedBy.push(errId);
  input.setAttr("aria-describedby", describedBy.join(" "));
  return {
    input,
    setError: (message) => {
      err.setText(message ?? "");
      if (message) input.setAttr("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
  };
}
/**
 * Loose typing → "HH:MM". Accepts "930", "9:30", "9.30", "14 30", "9", "9pm", "9:30 am".
 * Returns the raw text unchanged when it can't be read, so validation can flag it.
 */
function normalizeTime(raw) {
  const t = raw.trim().toLowerCase();
  if (!t) return "";
  const m = /^(\d{1,2})(?:[:.\s]?(\d{2}))?\s*([ap])?\.?m?\.?$/.exec(t);
  if (!m) return raw;
  let h = Number(m[1]);
  const min = m[2] === void 0 ? 0 : Number(m[2]);
  if (m[3]) {
    if (h < 1 || h > 12) return raw;
    h = h % 12 + (m[3] === "p" ? 12 : 0);
  }
  if (h > 23 || min > 59) return raw;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
/** "23:55" + 10 → "00:05". Wraps around the day. */
function shiftTime(hhmm, deltaMin) {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  const total = ((Number(m[1]) * 60 + Number(m[2]) + deltaMin) % 1440 + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
/**
 * Time entry: a big HH:MM box with −/+ steppers and Now/Clear, instead of the
 * native time input (12/24h by OS locale, fiddly segments, tiny on desktop).
 * Arrow keys nudge ±1 min, Shift+arrow ±15, buttons ±5.
 */
function timeField(parent, opts) {
  const wrap = parent.createDiv({ cls: "focus-logger-field focus-logger-timefield" });
  const id = nextId("time");
  const errId = `${id}-error`;
  const hintId = `${id}-hint`;
  const labelId = `${id}-label`;
  wrap.createEl("label", { text: opts.label, attr: { for: id, id: labelId } });
  const box = wrap.createDiv({ cls: "focus-logger-timebox", attr: { role: "group", "aria-labelledby": labelId } });
  const minus = box.createEl("button", { cls: "focus-logger-step", text: "−", attr: { type: "button", "aria-label": `${opts.label}: 5 minutes earlier` } });
  const input = box.createEl("input", {
    type: "text",
    attr: { id, name: opts.name, inputmode: "numeric", autocomplete: "off", spellcheck: "false", maxlength: "8", placeholder: "--:--" }
  });
  const plus = box.createEl("button", { cls: "focus-logger-step", text: "+", attr: { type: "button", "aria-label": `${opts.label}: 5 minutes later` } });
  input.value = opts.value ?? "";
  const actions = wrap.createDiv({ cls: "focus-logger-time-actions" });
  const nowBtn = actions.createEl("button", { cls: "focus-logger-time-action", text: "Now", attr: { type: "button", "aria-label": `${opts.label}: set to now` } });
  const clearBtn = opts.optional ? actions.createEl("button", { cls: "focus-logger-time-action", text: "Clear", attr: { type: "button", "aria-label": `Clear ${opts.label}` } }) : null;
  const set = (v) => {
    if (input.value === v) return;
    input.value = v;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const sync = () => {
    box.toggleClass("is-empty", input.value.trim() === "");
    if (clearBtn) clearBtn.toggleClass("is-hidden", input.value.trim() === "");
  };
  const step = (delta) => {
    const cur = normalizeTime(input.value);
    set(shiftTime(/^\d{2}:\d{2}$/.test(cur) ? cur : clock(/* @__PURE__ */ new Date()), cur ? delta : 0));
  };
  minus.addEventListener("click", () => step(-5));
  plus.addEventListener("click", () => step(5));
  nowBtn.addEventListener("click", () => {
    set(clock(/* @__PURE__ */ new Date()));
    input.focus();
  });
  clearBtn?.addEventListener("click", () => {
    set("");
    input.focus();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    step((e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 15 : 1));
  });
  input.addEventListener("focus", () => input.select());
  input.addEventListener("blur", () => set(normalizeTime(input.value)));
  input.addEventListener("input", sync);
  sync();
  const describedBy = [];
  if (opts.hint) {
    wrap.createEl("p", { cls: "focus-logger-hint", text: opts.hint, attr: { id: hintId } });
    describedBy.push(hintId);
  }
  const err = wrap.createEl("p", { cls: "focus-logger-error", attr: { id: errId, "aria-live": "polite" } });
  describedBy.push(errId);
  input.setAttr("aria-describedby", describedBy.join(" "));
  return {
    input,
    setError: (message) => {
      err.setText(message ?? "");
      if (message) input.setAttr("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
  };
}
var SAVE_TO_OPTIONS = [
  { value: "both", label: "Daily + task" },
  { value: "task", label: "Task only" },
  { value: "daily", label: "Daily only" }
];
/**
 * Task file + "Save to" switch. Both start from what was used last time, so the
 * usual case needs no clicks here at all.
 */
var Destination = class {
  constructor(parent, deps, onChange) {
    this.choose = deps.choose;
    this.onChange = onChange;
    this.file = deps.initialFile ?? null;
    this.saveTo = deps.initialSaveTo ?? "both";
    const wrap = parent.createDiv({ cls: "focus-logger-field focus-logger-destination" });
    const labelId = nextId("task-label");
    const hintId = nextId("dest-hint");
    wrap.createEl("span", { cls: "focus-logger-label", text: "Task or project file", attr: { id: labelId } });
    this.row = wrap.createDiv({
      cls: "focus-logger-task-row",
      attr: { role: "group", "aria-labelledby": labelId, "aria-describedby": hintId }
    });
    this.nameEl = this.row.createSpan({ cls: "focus-logger-task-name", attr: { "aria-live": "polite" } });
    const chooseBtn = this.row.createEl("button", { text: "Change\u2026", attr: { type: "button" } });
    this.clearBtn = this.row.createEl("button", { text: "Clear", attr: { type: "button" } });
    const fs = wrap.createEl("fieldset", { cls: "focus-logger-saveto", attr: { "aria-describedby": hintId } });
    fs.createEl("legend", { cls: "focus-logger-label", text: "Save to" });
    const group = fs.createDiv({ cls: "focus-logger-seg-group" });
    const name = nextId("saveto");
    for (const o of SAVE_TO_OPTIONS) {
      const lab = group.createEl("label", { cls: "focus-logger-seg" });
      const input = lab.createEl("input", { type: "radio", attr: { name, value: o.value } });
      input.checked = o.value === this.saveTo;
      lab.createSpan({ text: o.label });
      input.addEventListener("change", () => {
        if (!input.checked) return;
        this.saveTo = o.value;
        this.render();
      });
    }
    this.hintEl = wrap.createEl("p", { cls: "focus-logger-hint", attr: { id: hintId, "aria-live": "polite" } });
    chooseBtn.addEventListener("click", () => this.choose((f) => this.set(f)));
    this.clearBtn.addEventListener("click", () => this.set(null));
    this.render();
  }
  set(f) {
    const prev = this.file;
    this.file = f;
    this.render();
    this.onChange?.(f, prev);
  }
  render() {
    const f = this.file;
    this.nameEl.setText(f ? f.basename : "None");
    this.nameEl.toggleClass("is-empty", f === null);
    if (f) this.nameEl.setAttr("title", f.path);
    else this.nameEl.removeAttribute("title");
    this.clearBtn.disabled = f === null;
    this.row.toggleClass("is-muted", this.saveTo === "daily");
    const err = this.validate();
    this.hintEl.toggleClass("focus-logger-error", err !== null);
    this.hintEl.toggleClass("focus-logger-hint", err === null);
    if (err) this.hintEl.setText(err);
    else if (!f || this.saveTo === "daily") this.hintEl.setText("Goes to today's daily note only.");
    else if (this.saveTo === "task") this.hintEl.setText(`Goes to ${f.basename} only.`);
    else this.hintEl.setText(`Goes to today's daily note and ${f.basename}.`);
  }
  validate() {
    return this.saveTo === "task" && !this.file ? "Task only needs a task file. Choose one, or pick Daily only." : null;
  }
  get value() {
    const toTask = this.saveTo !== "daily" && this.file !== null;
    return {
      taskPath: toTask ? this.file.path : null,
      toDaily: this.saveTo !== "task" || !toTask,
      remember: { lastTaskPath: this.file?.path ?? "", saveTo: this.saveTo }
    };
  }
};
var FormModal = class extends import_obsidian2.Modal {
  constructor() {
    super(...arguments);
    this.state = { status: "idle" };
    this.statusEl = null;
    this.submitBtn = null;
    this.submitText = "";
  }
  onOpen() {
    this.modalEl.addClass("focus-logger-modal");
    this.titleEl.setText(this.heading);
    const form = this.contentEl.createEl("form", { attr: { novalidate: "true" } });
    this.build(form);
    this.statusEl = form.createEl("p", { cls: "focus-logger-status", attr: { role: "status", "aria-live": "polite" } });
    const buttons = form.createDiv({ cls: "modal-button-container" });
    this.addExtraButtons(buttons);
    const cancel = buttons.createEl("button", { text: "Cancel", attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    this.submitBtn = buttons.createEl("button", { cls: "mod-cta", text: this.submitText, attr: { type: "submit" } });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      void this.runSubmit();
    });
    form.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        void this.runSubmit();
      }
    });
    this.render();
    this.focusFirst();
  }
  onClose() {
    this.contentEl.empty();
  }
  setSubmitText(text) {
    this.submitText = text;
  }
  addExtraButtons(_container) {
  }
  focusFirst() {
    this.contentEl.querySelector("input:not([disabled]), textarea")?.focus();
  }
  async runSubmit() {
    if (this.state.status === "saving") return;
    this.setState({ status: "saving" });
    try {
      const err = await this.submit();
      if (err === null) {
        this.setState({ status: "idle" });
        this.close();
      } else {
        this.setState({ status: "error", message: err });
      }
    } catch (e) {
      this.setState({ status: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }
  setState(s) {
    this.state = s;
    this.render();
  }
  render() {
    if (!this.statusEl || !this.submitBtn) return;
    const s = this.state;
    switch (s.status) {
      case "idle":
        this.statusEl.setText("");
        this.statusEl.removeClass("is-error");
        this.submitBtn.disabled = false;
        this.submitBtn.setText(this.submitText);
        break;
      case "saving":
        this.statusEl.setText("Saving\u2026");
        this.statusEl.removeClass("is-error");
        this.submitBtn.disabled = true;
        break;
      case "error":
        this.statusEl.setText(`Couldn't save: ${s.message}`);
        this.statusEl.addClass("is-error");
        this.submitBtn.disabled = false;
        this.submitBtn.setText("Try again");
        break;
      default:
        assertNever(s);
    }
  }
};
var KIND_LABEL = { task: "Task \xB7 ", project: "Project \xB7 ", note: "" };
var TaskFileSuggestModal = class extends import_obsidian2.FuzzySuggestModal {
  constructor(app, items, onPick) {
    super(app);
    this.items = items;
    this.onPick = onPick;
    this.setPlaceholder("Pick a task or project file (or search any note)\u2026");
    if (import_obsidian2.Platform.isDesktop) {
      this.setInstructions([
        { command: "\u2191\u2193", purpose: "move" },
        { command: "\u21B5", purpose: "choose" },
        { command: "esc", purpose: "cancel" }
      ]);
    }
  }
  getItems() {
    return this.items;
  }
  getItemText(item) {
    return item.file.path;
  }
  renderSuggestion(match, el) {
    const { file, kind } = match.item;
    el.addClass("focus-logger-suggestion");
    el.createDiv({ text: file.basename });
    el.createEl("small", { cls: "focus-logger-hint", text: `${KIND_LABEL[kind]}${file.parent?.path ?? ""}` });
  }
  onChooseItem(item) {
    this.onPick(item.file);
  }
};
var LogModal = class extends FormModal {
  constructor(app, deps, onSubmit) {
    super(app);
    this.deps = deps;
    this.onSubmit = onSubmit;
    this.heading = "Log an activity";
    this.setSubmitText("Log it");
  }
  build(form) {
    this.what = textField(form, { name: "activity", label: "What did you do?", multiline: true, hint: keyHint("Ctrl+Enter to save.") });
    const quick = form.createDiv({ cls: "focus-logger-field" });
    const quickId = nextId("quick");
    quick.createEl("span", { cls: "focus-logger-label", text: "How long, ending now?", attr: { id: quickId } });
    const chips = quick.createDiv({ cls: "focus-logger-chips", attr: { role: "group", "aria-labelledby": quickId } });
    const presets = [[0, "Just now"], [15, "15 min"], [30, "30 min"], [45, "45 min"], [60, "1 h"], [90, "1.5 h"]];
    this.chipBtns = presets.map(([min, label]) => {
      const b = chips.createEl("button", { cls: "focus-logger-chip", text: label, attr: { type: "button", "aria-pressed": String(min === 0) } });
      b.addEventListener("click", () => this.applyPreset(min, b));
      return b;
    });
    const row = form.createDiv({ cls: "focus-logger-time-row" });
    this.start = timeField(row, { name: "start", label: "Start", value: clock(/* @__PURE__ */ new Date()) });
    row.createSpan({ cls: "focus-logger-time-arrow", text: "→", attr: { "aria-hidden": "true" } });
    this.end = timeField(row, { name: "end", label: "End (optional)", optional: true });
    this.durationEl = form.createEl("p", { cls: "focus-logger-duration", attr: { "aria-live": "polite" } });
    for (const f of [this.start, this.end]) f.input.addEventListener("input", () => {
      this.markPreset(null);
      this.updateDuration();
    });
    this.updateDuration();
    this.picker = new Destination(form, this.deps);
  }
  /** Live "45 min" readout under the two times, so a typo shows before saving. */
  updateDuration() {
    const s = /^\d{2}:\d{2}$/.test(this.start.input.value) ? this.start.input.value : normalizeTime(this.start.input.value);
    const e = /^\d{2}:\d{2}$/.test(this.end.input.value) ? this.end.input.value : normalizeTime(this.end.input.value);
    const today = /* @__PURE__ */ new Date();
    const from = atTimeOf(today, s);
    const to = e ? atTimeOf(today, e) : null;
    this.durationEl.removeClass("is-warn");
    if (!from) return this.durationEl.setText("");
    if (!e) return this.durationEl.setText("No end time — logged as a single moment.");
    if (!to) return this.durationEl.setText("");
    let mins = minutesBetween(from, to);
    if (to < from) mins = from.getTime() - to.getTime() > 12 * 36e5 ? minutesBetween(from, new Date(to.getTime() + 864e5)) : 0;
    if (mins === 0) {
      this.durationEl.addClass("is-warn");
      return this.durationEl.setText("End is not after start.");
    }
    this.durationEl.setText(`Duration \xB7 ${formatDuration(mins)}${to < from ? " (crosses midnight)" : ""}`);
  }
  applyPreset(min, btn) {
    const now = /* @__PURE__ */ new Date();
    this.start.input.value = clock(new Date(now.getTime() - min * 6e4));
    this.end.input.value = min > 0 ? clock(now) : "";
    for (const f of [this.start, this.end]) f.input.dispatchEvent(new Event("input", { bubbles: true }));
    this.start.setError(null);
    this.end.setError(null);
    this.markPreset(btn);
  }
  markPreset(active) {
    for (const b of this.chipBtns) b.setAttr("aria-pressed", String(b === active));
  }
  async submit() {
    const text = this.what.input.value.trim();
    const today = /* @__PURE__ */ new Date();
    // Ctrl+Enter can submit without a blur, so tidy "930" → "09:30" here too.
    for (const f of [this.start, this.end]) f.input.value = normalizeTime(f.input.value);
    let at = atTimeOf(today, this.start.input.value);
    const endRaw = this.end.input.value.trim();
    const until = endRaw ? atTimeOf(today, endRaw) : null;
    // 23:40 \u2192 00:10 crossed midnight: the start belongs to yesterday.
    if (at && until && until < at && at.getTime() - until.getTime() > 12 * 36e5) at = new Date(at.getTime() - 864e5);
    const textErr = text ? null : "Write what you did.";
    const startErr = at ? null : "Enter a start time like 14:30.";
    const endErr = endRaw && !until ? "Enter an end time like 15:00, or leave it empty." : at && until && until <= at ? "End time must be after the start time." : null;
    this.what.setError(textErr);
    this.start.setError(startErr);
    this.end.setError(endErr);
    const firstBad = textErr ? this.what.input : startErr ? this.start.input : endErr ? this.end.input : null;
    if (firstBad || !at) {
      firstBad?.focus();
      return "Fix the highlighted field.";
    }
    const destErr = this.picker.validate();
    if (destErr) return destErr;
    await this.onSubmit({ text, at, until, ...this.picker.value });
    return null;
  }
};
var StartModal = class extends FormModal {
  constructor(app, deps, onSubmit) {
    super(app);
    this.deps = deps;
    this.onSubmit = onSubmit;
    this.heading = "Start a focus session";
    this.setSubmitText("Start");
  }
  build(form) {
    this.title = textField(form, {
      name: "title",
      label: "What are you working on?",
      hint: keyHint("Enter to start.")
    });
    const more = form.createEl("details", { cls: "focus-logger-more" });
    more.createEl("summary", { text: "Add details" });
    this.details = textField(more, { name: "details", label: "Details", multiline: true, placeholder: "Goal for this session, notes\u2026" });
    this.picker = new Destination(form, this.deps, (f, prev) => {
      const current = this.title.input.value.trim();
      if (f && (!current || current === prev?.basename)) this.title.input.value = f.basename;
    });
    if (this.deps.initialFile) this.title.input.value = this.deps.initialFile.basename;
  }
  focusFirst() {
    this.title.input.focus();
    this.title.input.select();
  }
  async submit() {
    const title = this.title.input.value.trim();
    this.title.setError(title ? null : "Say what you're working on.");
    if (!title) {
      this.title.input.focus();
      return "Fill in the highlighted field.";
    }
    const destErr = this.picker.validate();
    if (destErr) return destErr;
    await this.onSubmit({ title, details: this.details.input.value.trim(), ...this.picker.value });
    return null;
  }
};
var StopModal = class extends FormModal {
  constructor(app, session, onSubmit, onChangeTask) {
    super(app);
    this.session = session;
    this.onSubmit = onSubmit;
    this.onChangeTask = onChangeTask;
    this.heading = "Stop focus session";
    this.setSubmitText("Stop and log");
  }
  build(form) {
    const started = new Date(this.session.startedAt);
    const hero = form.createDiv({ cls: "focus-logger-hero" });
    const clockEl = hero.createDiv({ cls: "focus-logger-clock", attr: { role: "timer", "aria-label": "Elapsed time" } });
    hero.createDiv({ cls: "focus-logger-hero-title", text: this.session.title });
    const taskName = this.session.taskPath?.split("/").pop()?.replace(/\.md$/, "") ?? null;
    const where = [this.session.logToDaily ? "Daily note" : null, taskName].filter((x) => x !== null).join(" + ");
    const since = new Intl.DateTimeFormat(void 0, { hour: "numeric", minute: "2-digit" }).format(started);
    hero.createDiv({ cls: "focus-logger-hint", text: `Since ${since} \xB7 saving to ${where}` });
    const tick = () => clockEl.setText(elapsedSeconds(started, /* @__PURE__ */ new Date()));
    tick();
    this.tickTimer = window.setInterval(tick, 1e3);
    this.outcome = textField(form, { name: "outcome", label: "What did you get done? (optional)", multiline: true, hint: keyHint("Ctrl+Enter to stop and log.") });
  }
  onClose() {
    window.clearInterval(this.tickTimer);
    super.onClose();
  }
  addExtraButtons(container) {
    const change = container.createEl("button", { text: "Change task file\u2026", attr: { type: "button" } });
    change.addEventListener("click", () => {
      this.close();
      this.onChangeTask();
    });
  }
  async submit() {
    await this.onSubmit(this.outcome.input.value.trim());
    return null;
  }
};

// src/settings.ts
var import_obsidian4 = require("obsidian");

// src/vault.ts
var import_obsidian3 = require("obsidian");

// src/sections.ts
// Time may be wrapped in a style: `14:30`, **14:30**, _14:30_, ==14:30== or plain.
var TIME_KEY = /^\s*[-*+]\s+[`*_=\[(]{0,4}((?:\d{4}-\d{2}-\d{2} )?\d{2}:\d{2})(?!\d)/;
var SECTION_END = /^(#{1,6}\s|>|(?:-{3,}|\*{3,}|_{3,})\s*$)/;
var BULLET = /^\s*[-*]\s/;
var EMPTY_BULLET = /^\s*[-*]\s*$/;
function timeKey(line) {
  return TIME_KEY.exec(line)?.[1] ?? null;
}
function normaliseHeading(h) {
  return h.trim().replace(/\s+/g, " ").toLowerCase();
}
function headingText(line) {
  const m = /^#{1,6}\s+(.*)$/.exec(line.trim());
  return m ? m[1] ?? "" : null;
}
/** Letters and digits only: "☀️ Karma: Log" → "karma log". */
function looseKey(s) {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
/**
 * Exact heading first. Otherwise a heading whose words end with the wanted words,
 * so "## Log" finds "## ☀️ Karma: Log" (but not "## Backlog").
 */
function findHeading(lines, heading) {
  const wanted = normaliseHeading(heading);
  const exact = lines.findIndex((l) => normaliseHeading(l) === wanted);
  if (exact !== -1) return exact;
  const want = looseKey(headingText(heading) ?? heading);
  if (!want) return -1;
  return lines.findIndex((l) => {
    const t = headingText(l);
    if (t === null) return false;
    const k = looseKey(t);
    return k === want || k.endsWith(` ${want}`);
  });
}
function insertUnderHeading(data, heading, line) {
  const eol = data.includes("\r\n") ? "\r\n" : "\n";
  const lines = data.split(/\r?\n/);
  const h = findHeading(lines, heading);
  if (h === -1) {
    const body = data.replace(/\s+$/, "");
    const gap = body.length > 0 ? eol + eol : "";
    return `${body}${gap}${heading.trim()}${eol}${line}${eol}`;
  }
  let end = lines.length;
  for (let i = h + 1; i < lines.length; i++) {
    if (SECTION_END.test(lines[i] ?? "")) {
      end = i;
      break;
    }
  }
  for (let i = h + 1; i < end; i++) {
    if (EMPTY_BULLET.test(lines[i] ?? "")) {
      lines[i] = line;
      return lines.join(eol);
    }
  }
  const newKey = timeKey(line);
  let lastBullet = h;
  let firstLater = -1;
  for (let i = h + 1; i < end; i++) {
    const l = lines[i] ?? "";
    if (!BULLET.test(l)) continue;
    lastBullet = i;
    const k = timeKey(l);
    if (firstLater === -1 && newKey !== null && k !== null && k > newKey) firstLater = i;
  }
  lines.splice(firstLater !== -1 ? firstLater : lastBullet + 1, 0, line);
  return lines.join(eol);
}
function replaceLine(data, oldLine, newLine) {
  const eol = data.includes("\r\n") ? "\r\n" : "\n";
  const lines = data.split(/\r?\n/);
  const want = oldLine.trimEnd();
  const i = lines.findIndex((l) => l.trimEnd() === want);
  if (i === -1) return null;
  lines[i] = newLine;
  return lines.join(eol);
}

// src/vault.ts
var FALLBACK_DAILY = { folder: "", format: "YYYY-MM-DD", template: "", source: "default" };
function pluginInstance(app, id) {
  const registry = Reflect.get(app, "plugins");
  if (!isRecord(registry)) return void 0;
  const plugins = registry["plugins"];
  return isRecord(plugins) ? plugins[id] : void 0;
}
function pluginSettings(app, id) {
  const p = pluginInstance(app, id);
  const s = isRecord(p) ? p["settings"] : void 0;
  return isRecord(s) ? s : void 0;
}
function readDailyFrom(raw, source) {
  if (!isRecord(raw)) return null;
  return {
    folder: str(raw["folder"], "").trim(),
    format: str(raw["format"], "").trim() || FALLBACK_DAILY.format,
    template: str(raw["template"], "").trim(),
    source
  };
}
function dailyConfig(app, settings) {
  let cfg = dailyConfigFromPlugins(app);
  const folder = settings.dailyFolder.replace(/\/+$/, "");
  if (folder) cfg = { ...cfg, folder, source: "this plugin's setting" };
  if (settings.dailyFormat) cfg = { ...cfg, format: settings.dailyFormat, source: "this plugin's setting" };
  return cfg;
}
function dailyConfigFromPlugins(app) {
  const periodic = pluginSettings(app, "periodic-notes");
  const pDaily = periodic?.["daily"];
  if (isRecord(pDaily) && pDaily["enabled"] === true) {
    const cfg = readDailyFrom(pDaily, "Periodic Notes");
    if (cfg) return cfg;
  }
  const internal = Reflect.get(app, "internalPlugins");
  if (isRecord(internal) && typeof internal["getPluginById"] === "function") {
    const core = Reflect.apply(internal["getPluginById"], internal, ["daily-notes"]);
    const instance = isRecord(core) ? core["instance"] : void 0;
    const cfg = readDailyFrom(isRecord(instance) ? instance["options"] : void 0, "Daily notes");
    if (cfg) return cfg;
  }
  return FALLBACK_DAILY;
}
async function ensureFolder(app, path) {
  if (!path) return null;
  const existing = app.vault.getAbstractFileByPath(path);
  if (existing instanceof import_obsidian3.TFolder) return existing;
  await app.vault.createFolder(path);
  const created = app.vault.getAbstractFileByPath(path);
  return created instanceof import_obsidian3.TFolder ? created : null;
}
function templateFile(app, template) {
  if (!template) return null;
  const path = (0, import_obsidian3.normalizePath)(template.endsWith(".md") ? template : `${template}.md`);
  const f = app.vault.getAbstractFileByPath(path);
  return f instanceof import_obsidian3.TFile ? f : null;
}
async function createWithTemplater(app, tpl, folder, name) {
  const plugin = pluginInstance(app, "templater-obsidian");
  const templater = isRecord(plugin) ? plugin["templater"] : void 0;
  if (!isRecord(templater) || typeof templater["create_new_note_from_template"] !== "function") return null;
  const result = await Reflect.apply(templater["create_new_note_from_template"], templater, [
    tpl,
    folder ?? app.vault.getRoot(),
    name,
    false
  ]);
  return result instanceof import_obsidian3.TFile ? result : null;
}
async function getDailyNote(app, settings, day) {
  const heading = settings.dailyHeading;
  const cfg = dailyConfig(app, settings);
  const name = (0, import_obsidian3.moment)(day).format(cfg.format);
  const path = (0, import_obsidian3.normalizePath)(`${cfg.folder ? `${cfg.folder}/` : ""}${name}.md`);
  const existing = app.vault.getAbstractFileByPath(path);
  if (existing instanceof import_obsidian3.TFile) return existing;
  const folder = await ensureFolder(app, path.split("/").slice(0, -1).join("/"));
  const tpl = templateFile(app, cfg.template);
  if (tpl) {
    const m = (0, import_obsidian3.moment)(day);
    const fill = (text) => text.replace(/{{\s*yesterday\s*}}/gi, () => m.clone().subtract(1, "day").format(cfg.format)).replace(/{{\s*tomorrow\s*}}/gi, () => m.clone().add(1, "day").format(cfg.format)).replace(/{{\s*date(?::([^}]+?))?\s*}}/g, (_s, f) => m.format(f?.trim() || "YYYY-MM-DD")).replace(/{{\s*time(?::([^}]+?))?\s*}}/g, (_s, f) => m.format(f?.trim() || "HH:mm")).replace(/{{\s*title\s*}}/g, name);
    const raw = await app.vault.read(tpl);
    // Templater only for templates that use its <% %> syntax; {{date}} codes are filled for the note's own day.
    if (raw.includes("<%")) {
      const viaTemplater = await createWithTemplater(app, tpl, folder, name);
      if (viaTemplater) {
        await app.vault.process(viaTemplater, fill);
        return viaTemplater;
      }
    }
    return app.vault.create(path, fill(raw));
  }
  return app.vault.create(path, `${heading}
- 
`);
}
/** Headings in the daily template, e.g. ["## ☀️ Karma: Log", …], skipping ones built from {{date}} codes. */
function dailyTemplateHeadings(app, settings) {
  const tpl = templateFile(app, dailyConfig(app, settings).template);
  const hs = tpl ? app.metadataCache.getFileCache(tpl)?.headings ?? [] : [];
  return hs.filter((h) => !h.heading.includes("{{") && !h.heading.includes("<%")).map((h) => `${"#".repeat(h.level)} ${h.heading}`);
}
async function writeLine(app, file, heading, line) {
  await app.vault.process(file, (data) => insertUnderHeading(data, heading, line));
}
async function replaceOrWrite(app, file, heading, oldLine, line) {
  await app.vault.process(file, (data) => (oldLine ? replaceLine(data, oldLine, line) : null) ?? insertUnderHeading(data, heading, line));
}
function link(app, file, fromPath) {
  return app.fileManager.generateMarkdownLink(file, fromPath);
}
function taskNotesConfig(app, settings) {
  const tn = pluginSettings(app, "tasknotes");
  const folder = settings.taskFolder || str(tn?.["tasksFolder"], "").trim();
  const tag = str(tn?.["taskTag"], "task").replace(/^#/, "").trim() || "task";
  return { folder: folder.replace(/\/+$/, ""), tag };
}
function tagsOf(fm) {
  const t = fm?.["tags"];
  const list = Array.isArray(t) ? t : typeof t === "string" ? t.split(/[,\s]+/) : [];
  return list.filter((x) => typeof x === "string").map((x) => x.replace(/^#/, ""));
}
function frontmatter(app, file) {
  const fm = app.metadataCache.getFileCache(file)?.frontmatter;
  return isRecord(fm) ? fm : void 0;
}
function isTaskFile(app, settings, file) {
  const { folder, tag } = taskNotesConfig(app, settings);
  if (folder && file.path.startsWith(`${folder}/`)) return true;
  return tagsOf(frontmatter(app, file)).includes(tag);
}
function isClosed(app, file) {
  const s = str(frontmatter(app, file)?.["status"], "").toLowerCase();
  return s === "done" || s === "completed" || s === "cancelled" || s === "canceled";
}
function isProjectFile(app, file) {
  return str(frontmatter(app, file)?.["type"], "").toLowerCase() === "project";
}
function pickableFiles(app, settings) {
  const recent = (a, b) => b.stat.mtime - a.stat.mtime;
  const all = app.vault.getMarkdownFiles();
  const tasks = all.filter((f) => isTaskFile(app, settings, f) && !isClosed(app, f)).sort(recent);
  const taken = new Set(tasks);
  const projects = all.filter((f) => !taken.has(f) && isProjectFile(app, f) && !isClosed(app, f)).sort(recent);
  for (const p of projects) taken.add(p);
  const rest = all.filter((f) => !taken.has(f)).sort((a, b) => a.path.localeCompare(b.path));
  return [
    ...tasks.map((file) => ({ file, kind: "task" })),
    ...projects.map((file) => ({ file, kind: "project" })),
    ...rest.map((file) => ({ file, kind: "note" }))
  ];
}
function timeEntries(fm) {
  const raw = fm["timeEntries"];
  return Array.isArray(raw) ? raw.filter(isRecord) : [];
}
async function openTimeEntry(app, settings, file, at, note) {
  if (!settings.syncTaskNotesTimeEntries || !isTaskFile(app, settings, file)) return;
  await app.fileManager.processFrontMatter(file, (fm) => {
    const entries = timeEntries(fm);
    entries.push({ startTime: (0, import_obsidian3.moment)(at).format(), description: note });
    fm["timeEntries"] = entries;
  });
}
async function addTimeEntry(app, settings, file, from, to, note) {
  if (!settings.syncTaskNotesTimeEntries || !isTaskFile(app, settings, file)) return;
  await app.fileManager.processFrontMatter(file, (fm) => {
    const entries = timeEntries(fm);
    entries.push({ startTime: (0, import_obsidian3.moment)(from).format(), endTime: (0, import_obsidian3.moment)(to).format(), description: note });
    fm["timeEntries"] = entries;
  });
}
async function closeTimeEntry(app, settings, file, at) {
  if (!settings.syncTaskNotesTimeEntries || !isTaskFile(app, settings, file)) return;
  await app.fileManager.processFrontMatter(file, (fm) => {
    const entries = timeEntries(fm);
    const open = [...entries].reverse().find((e) => typeof e["startTime"] === "string" && e["endTime"] === void 0);
    if (!open) return;
    open["endTime"] = (0, import_obsidian3.moment)(at).format();
    fm["timeEntries"] = entries;
  });
}
function describeTaskFolder(app, settings) {
  const { folder, tag } = taskNotesConfig(app, settings);
  return folder ? `${folder} (or tagged #${tag})` : `notes tagged #${tag}`;
}

// src/settings.ts
var FocusLoggerSettingTab = class extends import_obsidian4.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    const s = this.plugin.settings;
    new import_obsidian4.Setting(containerEl).setName("Shortcuts").setHeading();
    const keys = containerEl.createEl("table", { cls: "focus-logger-keys" });
    const mobile = import_obsidian4.Platform.isMobile;
    const shortcuts = mobile ? [
      ["Log something you did", "Tap the \u{1F4D3} ribbon button, type, tap Log it"],
      ["Start a focus session", "Tap the ⏱ ribbon button, tap Start"],
      ["Start on remembered task, no dialog", "Command palette: “Start focus on remembered task” (or add it to the mobile toolbar)"],
      ["Stop the session", "Tap the red ■ ribbon button, tap Stop and log"],
      ["Change task mid-session", "Tap ■, then Change task file…"]
    ] : [
      ["Log something you did", "Ctrl+Alt+L, type, Ctrl+Enter"],
      ["Start a focus session", "Ctrl+Alt+F, Enter"],
      ["Start on remembered task, no dialog", "Ctrl+Alt+Shift+F"],
      ["Stop the session", "Ctrl+Alt+F, Ctrl+Enter"],
      ["Change task mid-session", "Click the timer in the status bar"]
    ];
    const mod = import_obsidian4.Platform.isMacOS ? (t) => t.replace(/Ctrl/g, "Cmd").replace(/Alt/g, "Option") : (t) => t;
    for (const [what, how] of shortcuts) {
      const tr = keys.createEl("tr");
      tr.createEl("th", { text: what, attr: { scope: "row" } });
      const td = tr.createEl("td");
      if (mobile) td.setText(how);
      else td.createEl("kbd", { text: mod(how) });
    }
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: mobile ? "Tip: Settings → Toolbar → add “Focus Logger” commands for one-tap start, stop and log." : "Change these under Settings → Hotkeys (search “Focus”)."
    });
    new import_obsidian4.Setting(containerEl).setName("Where lines are written").setHeading();
    new import_obsidian4.Setting(containerEl).setName("Daily note folder").setDesc("Leave empty to use your daily notes plugin's folder (or the vault root if there is none).").addText(
      (t) => t.setPlaceholder("Use daily notes setting").setValue(s.dailyFolder).onChange(async (v) => {
        s.dailyFolder = v.trim().replace(/\/+$/, "");
        await this.plugin.persist();
      })
    );
    const preview = new import_obsidian4.Setting(containerEl).setName("Daily note file name format").addText(
      (t) => t.setPlaceholder("Use daily notes setting").setValue(s.dailyFormat).onChange(async (v) => {
        s.dailyFormat = v.trim();
        await this.plugin.persist();
        showPreview();
      })
    );
    const showPreview = () => {
      const cfg = dailyConfig(this.app, s);
      const path = `${cfg.folder ? `${cfg.folder}/` : ""}${(0, import_obsidian4.moment)().format(cfg.format)}.md`;
      preview.setDesc(`Moment.js format, e.g. YYYY-MM-DD. Leave empty to use your daily notes plugin's format. Today's note: ${path}`);
    };
    showPreview();
    const headings = dailyTemplateHeadings(this.app, s);
    const headingSetting = new import_obsidian4.Setting(containerEl).setName("Daily note heading").setDesc(
      headings.length > 0 ? "Pick a heading from your daily template, or type any heading. Log lines go in the list under it." : "Log lines go in the list under this heading, e.g. ## Log. It's added at the end of the note if missing."
    );
    let headingInput = null;
    if (headings.length > 0) {
      const options = {};
      for (const h of headings) options[h] = h;
      if (!headings.includes(s.dailyHeading)) options[s.dailyHeading] = `${s.dailyHeading} (typed)`;
      headingSetting.addDropdown(
        (d) => d.addOptions(options).setValue(s.dailyHeading).onChange(async (v) => {
          s.dailyHeading = v;
          headingInput?.setValue(v);
          await this.plugin.persist();
        })
      );
    }
    headingSetting.addText((t) => {
      headingInput = t;
      t.setPlaceholder(DEFAULT_SETTINGS.dailyHeading).setValue(s.dailyHeading).onChange(async (v) => {
        s.dailyHeading = v.trim() || DEFAULT_SETTINGS.dailyHeading;
        await this.plugin.persist();
      });
    });
    new import_obsidian4.Setting(containerEl).setName("Task file heading").setDesc("Lines for a task go in the list under this heading in the task file, e.g. ## Time log. Added at the end if missing.").addText(
      (t) => t.setPlaceholder(DEFAULT_SETTINGS.taskHeading).setValue(s.taskHeading).onChange(async (v) => {
        s.taskHeading = v.trim() || DEFAULT_SETTINGS.taskHeading;
        await this.plugin.persist();
      })
    );
    // ── Line format: one style per part, so time / what / duration read apart ──
    new import_obsidian4.Setting(containerEl).setName("Line format").setDesc("How each logged line looks. Give each part a different style so your eye can tell them apart.").setHeading();
    const previewWrap = containerEl.createDiv({ cls: "focus-logger-format-preview" });
    previewWrap.createEl("div", { cls: "focus-logger-format-caption", text: "Preview" });
    const previewRendered = previewWrap.createDiv({ cls: "focus-logger-format-rendered" });
    const previewRaw = previewWrap.createEl("code", { cls: "focus-logger-format-raw" });
    const renderPreview = async () => {
      const line = formatLine(s, { time: "14:30-15:00", text: "Wrote the report", duration: "30 min", task: "[[Ship portfolio site]]", running: false });
      previewRaw.setText(line);
      previewRendered.empty();
      await import_obsidian4.MarkdownRenderer.render(this.app, line, previewRendered, "", this.plugin);
    };
    const partSetting = (name, desc, key) => new import_obsidian4.Setting(containerEl).setName(name).setDesc(desc).addDropdown(
      (d) => d.addOptions(PART_STYLES).setValue(s[key]).onChange(async (v) => {
        s[key] = isPartStyle(v) ? v : DEFAULT_SETTINGS[key];
        await this.plugin.persist();
        await renderPreview();
      })
    );
    partSetting("Time style", "Start–end time (and date, in task files).", "timeStyle");
    partSetting("Text style", "What you did.", "textStyle");
    partSetting("Duration style", "How long it took, or “running”.", "durationStyle");
    const customSetting = new import_obsidian4.Setting(containerEl).setName("Type the format yourself").addText(
      (t) => t.setPlaceholder("`{time}` **{text}** _{duration}_ ({task})").setValue(s.customFormat).onChange(async (v) => {
        s.customFormat = v;
        await this.plugin.persist();
        await renderPreview();
      })
    );
    const cd = customSetting.descEl;
    cd.appendText("Optional. Overrides the three styles above. Use ");
    for (const [i, tok] of ["{time}", "{text}", "{duration}", "{task}"].entries()) {
      if (i > 0) cd.appendText(i === 3 ? " and " : ", ");
      cd.createEl("code", { text: tok });
    }
    cd.appendText(". Leave empty to use the styles. Empty parts disappear with their brackets.");
    customSetting.controlEl.querySelector("input")?.addClass("focus-logger-format-input");
    new import_obsidian4.Setting(containerEl).setDesc("Only new lines use the new format. Existing lines stay as they are, and both kinds still sort by time.").addButton(
      (b) => b.setButtonText("Reset to recommended").onClick(async () => {
        s.timeStyle = DEFAULT_SETTINGS.timeStyle;
        s.textStyle = DEFAULT_SETTINGS.textStyle;
        s.durationStyle = DEFAULT_SETTINGS.durationStyle;
        s.customFormat = DEFAULT_SETTINGS.customFormat;
        await this.plugin.persist();
        this.display();
      })
    );
    void renderPreview();
    new import_obsidian4.Setting(containerEl).setName("Save to").setDesc("Where new entries go. The dialogs remember the last choice you made, which also updates this.").addDropdown(
      (d) => d.addOptions({ both: "Daily note + task file", task: "Task file only", daily: "Daily note only" }).setValue(s.saveTo).onChange(async (v) => {
        s.saveTo = SAVE_TO_VALUES.includes(v) ? v : "both";
        await this.plugin.persist();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Floating timer on phone").setDesc("While a session runs, show a small timer at the bottom of the screen. Tap it to stop. (Phones have no status bar.)").addToggle(
      (t) => t.setValue(s.mobileTimer).onChange(async (v) => {
        s.mobileTimer = v;
        await this.plugin.persist();
        this.plugin.renderStatus();
      })
    );
    const remembered = s.lastTaskPath ? this.app.vault.getAbstractFileByPath(s.lastTaskPath) : null;
    new import_obsidian4.Setting(containerEl).setName("Remembered task file").setDesc(remembered ? `${s.lastTaskPath} is pre-filled in every dialog.` : "None. Choose one in any dialog and it stays until you clear it.").addButton(
      (b) => b.setButtonText("Forget").setDisabled(!s.lastTaskPath).onClick(async () => {
        s.lastTaskPath = "";
        await this.plugin.persist();
        this.display();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Task files").setHeading();
    new import_obsidian4.Setting(containerEl).setName("Task folder").setDesc(`Leave empty to use TaskNotes' folder. Now using: ${describeTaskFolder(this.app, s)}.`).addText(
      (t) => t.setPlaceholder("Use TaskNotes setting").setValue(s.taskFolder).onChange(async (v) => {
        s.taskFolder = v.trim().replace(/\/+$/, "");
        await this.plugin.persist();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Keep TaskNotes time tracking in sync").setDesc("Also record sessions in the task's timeEntries property, so TaskNotes' timer and stats match.").addToggle(
      (t) => t.setValue(s.syncTaskNotesTimeEntries).onChange(async (v) => {
        s.syncTaskNotesTimeEntries = v;
        await this.plugin.persist();
      })
    );
  }
};

// src/main.ts
var FocusLoggerPlugin = class extends import_obsidian5.Plugin {
  constructor() {
    super(...arguments);
    this.statusEl = null;
    /** The ribbon button doubles as the timer display on mobile, where the status bar is hidden. */
    this.ribbonEl = null;
    this.chooseFile = (onPick) => {
      new TaskFileSuggestModal(this.app, pickableFiles(this.app, this.settings), onPick).open();
    };
  }
  get settings() {
    return this.data.settings;
  }
  get session() {
    return this.data.session;
  }
  async onload() {
    const raw = await this.loadData();
    this.data = parsePluginData(raw);
    this.addSettingTab(new FocusLoggerSettingTab(this.app, this));
    this.ribbonEl = this.addRibbonIcon("timer", "Start focus session", () => this.toggleFocus());
    this.addRibbonIcon("notebook-pen", "Log an activity", () => this.openLog());
    this.headerEls = /* @__PURE__ */ new Map();
    if (import_obsidian5.Platform.isMobile) {
      const sync = () => this.syncHeader();
      this.app.workspace.onLayoutReady(sync);
      this.registerEvent(this.app.workspace.on("layout-change", sync));
      this.registerEvent(this.app.workspace.on("active-leaf-change", sync));
      this.register(() => this.headerEls.forEach((el) => el.remove()));
    }
    this.addCommand({
      id: "log-activity",
      name: "Log an activity",
      hotkeys: [{ modifiers: ["Mod", "Alt"], key: "L" }],
      callback: () => this.openLog()
    });
    this.addCommand({
      id: "toggle-focus",
      name: "Start or stop focus session",
      hotkeys: [{ modifiers: ["Mod", "Alt"], key: "F" }],
      callback: () => this.toggleFocus()
    });
    this.addCommand({
      id: "quick-start-last-task",
      name: "Start focus on remembered task (no dialog)",
      hotkeys: [{ modifiers: ["Mod", "Alt", "Shift"], key: "F" }],
      callback: () => this.quickStart()
    });
    this.addCommand({
      id: "start-focus",
      name: "Start focus session",
      checkCallback: (checking) => {
        if (this.session) return false;
        if (!checking) this.openStart();
        return true;
      }
    });
    this.addCommand({
      id: "stop-focus",
      name: "Stop focus session",
      checkCallback: (checking) => {
        if (!this.session) return false;
        if (!checking) this.openStop();
        return true;
      }
    });
    this.addCommand({
      id: "change-task-file",
      name: "Change task file of focus session",
      checkCallback: (checking) => {
        if (!this.session) return false;
        if (!checking) this.openChangeTask();
        return true;
      }
    });
    this.statusEl = this.addStatusBarItem();
    this.statusEl.addClass("focus-logger-status-bar", "mod-clickable");
    this.statusEl.setAttr("role", "button");
    this.statusEl.setAttr("tabindex", "0");
    this.registerDomEvent(this.statusEl, "click", (e) => this.onStatusClick(e));
    this.registerDomEvent(this.statusEl, "keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.onStatusClick(e);
      }
    });
    this.pillEl = null;
    this.registerInterval(window.setInterval(() => this.renderStatus(), 15e3));
    this.renderStatus();
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        let changed = false;
        if (this.data.session?.taskPath === oldPath) {
          this.data.session.taskPath = file.path;
          changed = true;
        }
        if (this.settings.lastTaskPath === oldPath) {
          this.settings.lastTaskPath = file.path;
          changed = true;
        }
        if (changed) void this.persist();
      })
    );
  }
  async persist() {
    await this.saveData(this.data);
  }
  // ---------------------------------------------------------------- UI entry points
  toggleFocus() {
    if (this.session) this.openStop();
    else this.openStart();
  }
  onStatusClick(e) {
    if (!this.session) {
      this.openStart();
      return;
    }
    const menu = new import_obsidian5.Menu();
    menu.addItem((i) => i.setTitle("Stop and log\u2026").setIcon("square").onClick(() => this.openStop()));
    menu.addItem((i) => i.setTitle("Change task file\u2026").setIcon("file-symlink").onClick(() => this.openChangeTask()));
    menu.addItem((i) => i.setTitle("Log an activity\u2026").setIcon("notebook-pen").onClick(() => this.openLog()));
    if (e instanceof MouseEvent) menu.showAtMouseEvent(e);
    else if (this.statusEl) {
      const r = this.statusEl.getBoundingClientRect();
      menu.showAtPosition({ x: r.left, y: r.top });
    }
  }
  /** What every dialog starts from: the task file and "Save to" choice used last time. */
  modalDeps() {
    return {
      choose: this.chooseFile,
      initialFile: this.fileAt(this.settings.lastTaskPath || null),
      initialSaveTo: this.settings.saveTo
    };
  }
  async remember(r) {
    this.settings.lastTaskPath = r.lastTaskPath;
    this.settings.saveTo = r.saveTo;
    await this.persist();
  }
  openLog() {
    new LogModal(this.app, this.modalDeps(), async (input) => {
      await this.logActivity(input);
      await this.remember(input.remember);
    }).open();
  }
  openStart() {
    if (this.session) {
      new import_obsidian5.Notice(`A session is already running: ${this.session.title}`);
      return;
    }
    new StartModal(this.app, this.modalDeps(), async (input) => {
      await this.startSession(input);
      await this.remember(input.remember);
    }).open();
  }
  /** One keystroke: start on the remembered task file with the remembered "Save to", no dialog. */
  quickStart() {
    if (this.session) {
      new import_obsidian5.Notice(`A session is already running: ${this.session.title}`);
      return;
    }
    const task = this.fileAt(this.settings.lastTaskPath || null);
    if (!task) {
      this.openStart();
      return;
    }
    const saveTo = this.settings.saveTo;
    void this.startSession({
      title: task.basename,
      details: "",
      taskPath: saveTo === "daily" ? null : task.path,
      toDaily: saveTo !== "task"
    }).catch((e) => this.fail("Couldn't start the session", e));
  }
  openStop() {
    const s = this.session;
    if (!s) {
      new import_obsidian5.Notice("No focus session is running.");
      return;
    }
    new StopModal(this.app, s, (outcome) => this.stopSession(outcome), () => this.openChangeTask()).open();
  }
  openChangeTask() {
    this.chooseFile((f) => {
      void this.switchTask(f).catch((e) => this.fail("Couldn't change the task file", e));
    });
  }
  // ---------------------------------------------------------------- actions
  fileAt(path) {
    const f = path ? this.app.vault.getAbstractFileByPath(path) : null;
    return f instanceof import_obsidian5.TFile ? f : null;
  }
  async daily(at) {
    return getDailyNote(this.app, this.settings, at);
  }
  /** "[[a]], [[b]]" for the given files as seen from `fromPath`, or "" when there are none. */
  links(paths = [], fromPath = "") {
    const files = paths.map((p) => this.fileAt(p)).filter((f) => f !== null);
    return files.map((f) => link(this.app, f, fromPath)).join(", ");
  }
  /**
   * Every log line goes through here.
   * p: { time, text, dur?, paths?, from?, notes?, running?, suffix? }
   */
  line(p) {
    const task = this.links(p.paths, p.from);
    return formatLine(this.settings, {
      time: p.time,
      text: p.text,
      duration: p.dur ?? "",
      task,
      running: p.running === true
    }) + (p.suffix ?? "") + (p.notes ?? "");
  }
  /** " — details ✔ outcome", any part may be empty. */
  notes(details, outcome = "") {
    const parts = [oneLine(details), outcome ? `\u2714 ${oneLine(outcome)}` : ""].filter((p) => p.length > 0);
    return parts.length > 0 ? ` \u2014 ${parts.join(" ")}` : "";
  }
  /** Daily line while the session runs: "- 10:00 ▶ Title (links) · running — details". */
  runningDailyLine(s, start, dailyPath) {
    return this.line({ time: clock(start), text: s.title, dur: "running", paths: s.visited, from: dailyPath, notes: this.notes(s.details), running: true });
  }
  async logActivity(input) {
    const { at, until } = input;
    const text = oneLine(input.text);
    const task = this.fileAt(input.taskPath);
    const range = until ? `-${clock(until)}` : "";
    const dur = until ? formatDuration(minutesBetween(at, until)) : "";
    const toDaily = input.toDaily !== false || !task;
    if (toDaily) {
      const d = await this.daily(at);
      await writeLine(this.app, d, this.settings.dailyHeading, this.line({ time: clock(at) + range, text, dur, paths: task ? [task.path] : [], from: d.path }));
    }
    if (task) {
      await writeLine(this.app, task, this.settings.taskHeading, this.line({ time: stamp(at) + range, text, dur }));
      if (until) await addTimeEntry(this.app, this.settings, task, at, until, text);
    }
    const where = [toDaily ? "daily note" : null, task?.basename ?? null].filter((x) => x !== null).join(" + ");
    new import_obsidian5.Notice(`Logged ${clock(at)}${range} → ${where}`);
  }
  async startSession(input) {
    const now = /* @__PURE__ */ new Date();
    const task = this.fileAt(input.taskPath);
    const visited = task ? [task.path] : [];
    const toDaily = input.toDaily !== false || !task;
    let d = null;
    let dailyLine = null;
    if (toDaily) {
      d = await this.daily(now);
      dailyLine = this.runningDailyLine({ title: input.title, details: input.details, visited }, now, d.path);
      await writeLine(this.app, d, this.settings.dailyHeading, dailyLine);
    }
    let taskLine = null;
    if (task) {
      taskLine = this.line({ time: stamp(now), text: input.title, dur: "running", notes: this.notes(input.details), running: true });
      await writeLine(this.app, task, this.settings.taskHeading, taskLine);
      await openTimeEntry(this.app, this.settings, task, now, input.title);
    }
    this.data.session = {
      title: input.title,
      details: input.details,
      startedAt: now.toISOString(),
      segmentStartedAt: now.toISOString(),
      taskPath: task?.path ?? null,
      logToDaily: toDaily,
      visited,
      dailyPath: d?.path ?? null,
      dailyLine,
      taskLine
    };
    await this.persist();
    this.renderStatus();
    new import_obsidian5.Notice(`\u25B6 Focus: ${input.title}${import_obsidian5.Platform.isMobile ? " (tap the \u25A0 ribbon button to stop)" : ""}`);
  }
  /** Replace the "running" lines with one finished line each: start–end · duration — details ✔ outcome. */
  async stopSession(outcome) {
    const s = this.session;
    if (!s) return;
    const now = /* @__PURE__ */ new Date();
    const start = new Date(s.startedAt);
    const segStart = new Date(s.segmentStartedAt);
    const task = this.fileAt(s.taskPath);
    const total = formatDuration(minutesBetween(start, now));
    if (s.logToDaily || !task) {
      const d = this.fileAt(s.dailyPath) ?? await this.daily(start);
      const dailyDone = this.line({ time: `${clock(start)}-${clock(now)}`, text: s.title, dur: total, paths: s.visited, from: d.path, notes: this.notes(s.details, outcome) });
      await replaceOrWrite(this.app, d, this.settings.dailyHeading, s.dailyLine, dailyDone);
    }
    if (task) {
      const segment = formatDuration(minutesBetween(segStart, now));
      const taskDone = this.line({ time: `${stamp(segStart)}-${clock(now)}`, text: s.title, dur: segment, notes: this.notes(s.details, outcome) });
      await replaceOrWrite(this.app, task, this.settings.taskHeading, s.taskLine, taskDone);
      await closeTimeEntry(this.app, this.settings, task, now);
    }
    this.data.session = null;
    await this.persist();
    this.renderStatus();
    new import_obsidian5.Notice(`\u23F9 ${s.title}: ${clock(start)}\u2013${clock(now)} (${total})`);
  }
  /** Finish the old task file's line with its own start–end, and continue the same session in the new file. */
  async switchTask(next) {
    const s = this.session;
    if (!s) return;
    if (s.taskPath === next.path) {
      new import_obsidian5.Notice(`Already logging to ${next.basename}.`);
      return;
    }
    const now = /* @__PURE__ */ new Date();
    const segStart = new Date(s.segmentStartedAt);
    const prev = this.fileAt(s.taskPath);
    if (prev) {
      const segment = formatDuration(minutesBetween(segStart, now));
      const prevDone = this.line({ time: `${stamp(segStart)}-${clock(now)}`, text: s.title, dur: segment, suffix: ` (switched to ${link(this.app, next, prev.path)})` });
      await replaceOrWrite(this.app, prev, this.settings.taskHeading, s.taskLine, prevDone);
      await closeTimeEntry(this.app, this.settings, prev, now);
    }
    const taskLine = this.line({ time: stamp(now), text: s.title, dur: "running", suffix: " (continued)", running: true });
    await writeLine(this.app, next, this.settings.taskHeading, taskLine);
    await openTimeEntry(this.app, this.settings, next, now, s.title);
    const visited = s.visited.includes(next.path) ? s.visited : [...s.visited, next.path];
    let dailyPath = s.dailyPath;
    let dailyLine = s.dailyLine;
    if (s.logToDaily) {
      const d = this.fileAt(s.dailyPath) ?? await this.daily(new Date(s.startedAt));
      dailyLine = this.runningDailyLine({ ...s, visited }, new Date(s.startedAt), d.path);
      await replaceOrWrite(this.app, d, this.settings.dailyHeading, s.dailyLine, dailyLine);
      dailyPath = d.path;
    }
    this.data.session = { ...s, taskPath: next.path, segmentStartedAt: now.toISOString(), visited, dailyPath, dailyLine, taskLine };
    this.settings.lastTaskPath = next.path;
    await this.persist();
    this.renderStatus();
    new import_obsidian5.Notice(`\u21AA Now logging to ${next.basename}`);
  }
  fail(what, e) {
    new import_obsidian5.Notice(`${what}: ${e instanceof Error ? e.message : String(e)}`, 8e3);
  }
  // ---------------------------------------------------------------- status bar
  /** Phones hide the ribbon, so the timer also sits in the top bar of every open note. */
  syncHeader() {
    const open = /* @__PURE__ */ new Set();
    this.app.workspace.iterateRootLeaves((leaf) => {
      const view = leaf.view;
      if (!(view instanceof import_obsidian5.ItemView)) return;
      open.add(view);
      if (!this.headerEls.has(view)) this.headerEls.set(view, view.addAction("timer", "Start timer", () => this.toggleFocus()));
    });
    for (const view of [...this.headerEls.keys()]) if (!open.has(view)) this.headerEls.delete(view);
    this.paintHeader();
  }
  paintHeader() {
    const label = this.session ? "Stop timer" : "Start timer";
    this.headerEls.forEach((el) => {
      if (el.getAttribute("aria-label") === label) return;
      (0, import_obsidian5.setIcon)(el, this.session ? "square" : "timer");
      el.setAttr("aria-label", label);
    });
  }
  renderStatus() {
    const s = this.session;
    this.paintHeader();
    if (this.ribbonEl) {
      const label = s ? `Stop focus session: ${s.title} (${elapsed(new Date(s.startedAt), /* @__PURE__ */ new Date())})` : "Start focus session";
      (0, import_obsidian5.setIcon)(this.ribbonEl, s ? "square" : "timer");
      (0, import_obsidian5.setTooltip)(this.ribbonEl, label);
      this.ribbonEl.setAttr("aria-label", label);
      this.ribbonEl.toggleClass("focus-logger-ribbon-running", s !== null);
    }
    const el = this.statusEl;
    if (!el) return;
    el.empty();
    if (s) {
      const time = elapsed(new Date(s.startedAt), /* @__PURE__ */ new Date());
      el.createSpan({ cls: "focus-logger-dot", attr: { "aria-hidden": "true" } });
      el.createSpan({ text: `${time} \xB7 ${s.title}`, cls: "focus-logger-status-text" });
      el.setAttr("aria-label", `Focus session running: ${s.title}, ${time}. Click for options.`);
      el.addClass("is-running");
    } else {
      const icon = el.createSpan({ cls: "focus-logger-status-icon", attr: { "aria-hidden": "true" } });
      (0, import_obsidian5.setIcon)(icon, "timer");
      el.createSpan({ text: "Focus", cls: "focus-logger-status-text" });
      el.setAttr("aria-label", "Start a focus session");
      el.removeClass("is-running");
    }
    this.renderPill();
  }
  /** Phones hide the status bar, so a running session gets a small floating timer instead. */
  renderPill() {
    const s = this.session;
    const show = import_obsidian5.Platform.isMobile && this.settings.mobileTimer && s !== null;
    if (!show) {
      this.pillEl?.remove();
      this.pillEl = null;
      return;
    }
    if (!this.pillEl) {
      this.pillEl = document.body.createEl("button", { cls: "focus-logger-pill", attr: { type: "button" } });
      this.pillEl.addEventListener("click", () => this.openStop());
    }
    const time = elapsed(new Date(s.startedAt), /* @__PURE__ */ new Date());
    this.pillEl.empty();
    this.pillEl.createSpan({ cls: "focus-logger-dot", attr: { "aria-hidden": "true" } });
    this.pillEl.createSpan({ cls: "focus-logger-pill-time", text: time });
    this.pillEl.createSpan({ cls: "focus-logger-pill-title", text: s.title });
    this.pillEl.setAttr("aria-label", `Focus session running: ${s.title}, ${time}. Tap to stop.`);
  }
  onunload() {
    this.pillEl?.remove();
    this.pillEl = null;
  }
  /** Open (creating from the template if needed) the daily note for `day`. Used by the daily template's \u2190 / \u2192 links. */
  async openDaily(day, newTab = false) {
    const file = await this.daily(day instanceof Date ? day : new Date(day));
    await this.app.workspace.getLeaf(newTab).openFile(file);
  }
};
