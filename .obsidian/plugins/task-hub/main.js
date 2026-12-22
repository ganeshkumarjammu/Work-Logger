var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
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
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => TaskHubPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian9 = require("obsidian");

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/bridge.ts
var TIMER_EVENT = "work-os:timer";
function isApi(x) {
  if (typeof x !== "object" || x === null) return false;
  const r = x;
  return r["version"] === 1 && ["current", "start", "stop", "finish"].every((k) => typeof r[k] === "function");
}
function workOs(app) {
  const plugin = app.plugins?.getPlugin?.("work-os-logger");
  if (typeof plugin !== "object" || plugin === null || !("api" in plugin)) return null;
  const api = plugin.api;
  return isApi(api) ? api : null;
}

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/index.ts
var import_obsidian2 = require("obsidian");

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/model.ts
var STATUSES = {
  open: { label: "Open", symbol: " " },
  now: { label: "Do now", symbol: "!" },
  doing: { label: "In progress", symbol: "/" },
  done: { label: "Done", symbol: "x" },
  cancelled: { label: "Cancelled", symbol: "-" }
};
var STATUS_ORDER = ["open", "now", "doing", "done", "cancelled"];
var NOTE_WORDS = {
  tasknotes: {
    label: "TaskNotes: open / in-progress / done, completedDate",
    status: { open: "open", now: "now", doing: "in-progress", done: "done", cancelled: "cancelled" },
    doneKey: "completedDate"
  },
  workos: {
    label: "Work OS: todo / doing / done, done date",
    status: { open: "todo", now: "now", doing: "doing", done: "done", cancelled: "cancelled" },
    doneKey: "done"
  }
};
var BOARD_COLUMNS = ["open", "now", "doing", "done"];
var PRIORITIES = {
  high: { label: "High", rank: 3, emoji: "\u23EB" },
  medium: { label: "Medium", rank: 2, emoji: "\u{1F53C}" },
  low: { label: "Low", rank: 1, emoji: "\u{1F53D}" },
  none: { label: "No priority", rank: 0, emoji: "" }
};
var PRIORITY_CYCLE = ["none", "high", "medium", "low"];
function countSubtasks(nodes) {
  const acc = { done: 0, doing: 0, total: 0 };
  const walk = (list) => {
    for (const n of list) {
      if (n.status !== "cancelled") {
        acc.total += 1;
        if (n.status === "done") acc.done += 1;
        if (n.status === "doing" || n.status === "now") acc.doing += 1;
      }
      walk(n.children);
    }
  };
  walk(nodes);
  return acc;
}
function assertNever(x) {
  throw new Error(`Unhandled value: ${JSON.stringify(x)}`);
}

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/parse.ts
var TASK_LINE = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)(.)(\].*)$/;
var TASK_PREFIX = /^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[.\]\s*/;
var FIELD = /[[(]([\w-]+)::\s*([^\])]*)[\])]/g;
var DATE = /\d{4}-\d{2}-\d{2}/;
var BLOCK_ID = /(\s\^[\w-]+)$/;
var PRIORITY_MARKERS = /\s*(?:[⏫🔺🔼🔽⏬]|#priority\/\w+)/gu;
var PRIORITY_FIELD = /\s*[[(]priority::[^\])]*[\])]/gi;
var COMPLETION_MARKERS = /\s*(?:[[(]completion::[^\])]*[\])]|✅\s*\d{4}-\d{2}-\d{2})/gu;
function symbolToStatus(symbol) {
  switch (symbol) {
    case "x":
    case "X":
      return "done";
    case "!":
      return "now";
    case "/":
      return "doing";
    case "-":
      return "cancelled";
    default:
      return "open";
  }
}
var NOTE_STATUS = {
  open: "open",
  todo: "open",
  "to-do": "open",
  waiting: "open",
  someday: "open",
  now: "now",
  "do-now": "now",
  next: "now",
  "in-progress": "doing",
  doing: "doing",
  active: "doing",
  progress: "doing",
  done: "done",
  complete: "done",
  completed: "done",
  cancelled: "cancelled",
  canceled: "cancelled",
  dead: "cancelled"
};
function noteValueToStatus(value) {
  if (typeof value === "boolean") return value ? "done" : "open";
  if (typeof value !== "string") return "open";
  return NOTE_STATUS[value.trim().toLowerCase()] ?? "open";
}
function inlineField(text, key) {
  for (const m of text.matchAll(FIELD)) {
    if (m[1]?.toLowerCase() === key) return m[2]?.trim() ?? null;
  }
  return null;
}
function priorityFrom(value) {
  if (typeof value !== "string") return "none";
  const v = value.trim().toLowerCase();
  if (v === "high" || v === "highest" || v === "urgent" || v === "p1") return "high";
  if (v === "medium" || v === "med" || v === "p2") return "medium";
  if (v === "low" || v === "lowest" || v === "p3") return "low";
  return "none";
}
function parsePriority(text) {
  const field = inlineField(text, "priority");
  if (field) return priorityFrom(field);
  if (/[⏫🔺]|#priority\/high\b/u.test(text)) return "high";
  if (/🔼|#priority\/medium\b/u.test(text)) return "medium";
  if (/[🔽⏬]|#priority\/low\b/u.test(text)) return "low";
  return "none";
}
function dateFrom(value) {
  if (typeof value !== "string") return null;
  return DATE.exec(value)?.[0] ?? null;
}
function parseDue(text) {
  return dateFrom(inlineField(text, "due")) ?? /📅\s*(\d{4}-\d{2}-\d{2})/u.exec(text)?.[1] ?? null;
}
function parseCompletion(text) {
  return dateFrom(inlineField(text, "completion")) ?? /✅\s*(\d{4}-\d{2}-\d{2})/u.exec(text)?.[1] ?? null;
}
function parseEst(value) {
  if (typeof value === "number" && value > 0) return Math.round(value);
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (/^\d+$/.test(v)) return Number(v);
  const m = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/.exec(v);
  if (!m || !m[1] && !m[2]) return null;
  return Math.round(Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0));
}
function formatEst(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}
function cleanTitle(raw) {
  const t = raw.replace(TASK_PREFIX, "").replace(FIELD, "").replace(/[📅⏳🛫➕✅❌]\s*\d{4}-\d{2}-\d{2}/gu, "").replace(PRIORITY_MARKERS, "").replace(BLOCK_ID, "").replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").replace(/\[\[([^\]]+)\]\]/g, "$1").replace(/\*\*|__/g, "").replace(/\s{2,}/g, " ").trim();
  return t.length > 0 ? t : "(untitled task)";
}
function isBlankTask(raw) {
  return raw.replace(TASK_PREFIX, "").trim() === "";
}
function linkOnlyTarget(raw) {
  const body = raw.replace(TASK_PREFIX, "").replace(COMPLETION_MARKERS, "").trim();
  return /^\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]$/.exec(body)?.[1]?.trim() ?? null;
}
function insertUnderHeading(content, heading, line) {
  const name = heading.replace(/^#+\s*/, "").trim();
  const lines = content.split("\n");
  const at = lines.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#+\s*/, "").trim() === name);
  if (at === -1) return `${content.replace(/\s*$/, "")}

${heading.startsWith("#") ? heading : `## ${heading}`}
${line}
`;
  let end = lines.length;
  for (let j = at + 1; j < lines.length; j++) {
    if (/^#{1,6}\s/.test(lines[j] ?? "")) {
      end = j;
      break;
    }
  }
  let k = end - 1;
  while (k > at && (lines[k] ?? "").trim() === "") k--;
  while (k > at && isBlankTask(lines[k] ?? "") && TASK_LINE.test(lines[k] ?? "")) k--;
  lines.splice(k + 1, 0, line);
  return lines.join("\n");
}
function appendToken(line, token) {
  const id = BLOCK_ID.exec(line);
  const body = id ? line.slice(0, id.index) : line;
  return `${body.trimEnd()} ${token}${id ? id[1] : ""}`;
}
function applyStatus(line, status, today2, fmt) {
  let next = line.replace(TASK_LINE, (_m, head, _s, tail) => `${head}${STATUSES[status].symbol}${tail}`);
  next = next.replace(COMPLETION_MARKERS, "");
  if (status === "done") next = appendToken(next, fmt === "emoji" ? `\u2705 ${today2}` : `[completion:: ${today2}]`);
  return next;
}
function applyPriority(line, priority, fmt) {
  const stripped = line.replace(PRIORITY_FIELD, "").replace(PRIORITY_MARKERS, "");
  if (priority === "none") return stripped;
  return appendToken(stripped, fmt === "emoji" ? PRIORITIES[priority].emoji : `[priority:: ${priority}]`);
}
function applyDue(line, due, fmt) {
  if (!due) return line;
  return appendToken(line, fmt === "emoji" ? `\u{1F4C5} ${due}` : `[due:: ${due}]`);
}
var LEAD = /^[\t >]*/;
var leadOf = (line) => LEAD.exec(line)?.[0] ?? "";
function leadWidth(line) {
  let w = 0;
  for (const ch of leadOf(line)) w += ch === "	" ? 4 : 1;
  return w;
}
function blockEnd(lines, at) {
  const base = leadWidth(lines[at] ?? "");
  let end = at + 1;
  for (let j = at + 1; j < lines.length; j++) {
    const l = lines[j] ?? "";
    if (l.trim() === "") continue;
    if (leadWidth(l) <= base) break;
    end = j + 1;
  }
  return end;
}
function splitLines(content) {
  const eol = content.includes("\r\n") ? "\r" : "";
  return { lines: content.split("\n").map((l) => l.replace(/\r$/, "")), eol };
}
var joinLines = ({ lines, eol }) => lines.map((l, i) => i < lines.length - 1 ? `${l}${eol}` : l).join("\n");
function stillThere(lines, at, expected) {
  const l = lines[at];
  return l !== void 0 && l === expected && TASK_LINE.test(l);
}
function addChildAt(lines, at, text) {
  const end = blockEnd(lines, at);
  let childLead = null;
  for (let j = at + 1; j < end; j++) {
    const l = lines[j] ?? "";
    if (l.trim() === "") continue;
    const lead = leadOf(l);
    childLead ?? (childLead = lead);
    if (lead === childLead && TASK_LINE.test(l) && isBlankTask(l)) {
      lines[j] = `${lead}- [ ] ${text}`;
      return;
    }
  }
  lines.splice(end, 0, `${childLead ?? `${leadOf(lines[at] ?? "")}	`}- [ ] ${text}`);
}
function withChild(content, at, expected, text) {
  const doc = splitLines(content);
  if (!stillThere(doc.lines, at, expected)) return null;
  addChildAt(doc.lines, at, text);
  return joinLines(doc);
}
function withStep(content, text) {
  const doc = splitLines(content);
  const at = doc.lines.findIndex((l) => /^\s*[-*+]\s+\*\*Steps\*\*/.test(l));
  if (at === -1) return insertUnderHeading(content, "## Subtasks", `- [ ] ${text}`);
  addChildAt(doc.lines, at, text);
  return joinLines(doc);
}
function withoutBlock(content, at, expected) {
  const doc = splitLines(content);
  if (!stillThere(doc.lines, at, expected)) return null;
  doc.lines.splice(at, blockEnd(doc.lines, at) - at);
  return joinLines(doc);
}

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/settings.ts
var import_obsidian = require("obsidian");
var DEFAULT_SETTINGS = {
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
  fieldFormat: "dataview"
};
function normalizeFolder(p) {
  return p.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}
function stringList(v, fallback, clean) {
  if (!Array.isArray(v)) return fallback;
  return v.filter((x) => typeof x === "string").map(clean).filter((x) => x.length > 0);
}
function str(v, fallback) {
  return typeof v === "string" ? v : fallback;
}
function int(v, fallback, min, max) {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
}
var headingName = (h) => h.replace(/^#+\s*/, "").trim();
function parseSettings(raw) {
  const d = DEFAULT_SETTINGS;
  if (typeof raw !== "object" || raw === null) return { ...d };
  const r = raw;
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
    fieldFormat: r["fieldFormat"] === "emoji" ? "emoji" : "dataview"
  };
}
var under = (path, folder) => path === folder || path.startsWith(`${folder}/`);
function isIncluded(path, s) {
  if (s.excludeFolders.some((f) => under(path, f))) return false;
  return s.includeFolders.length === 0 || s.includeFolders.some((f) => under(path, f));
}
var TaskHubSettingTab = class extends import_obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    const s = this.plugin.settings;
    const save = async (patch) => {
      this.plugin.settings = { ...this.plugin.settings, ...patch };
      await this.plugin.saveSettings();
    };
    const lines = (v, clean) => v.split("\n").map(clean).filter((x) => x.length > 0);
    new import_obsidian.Setting(containerEl).setName("Folders").setHeading();
    new import_obsidian.Setting(containerEl).setName("Only look in these folders").setDesc("One folder per line. Leave empty to scan the whole vault.").addTextArea((t) => t.setPlaceholder("01_Journal\n02_Projects").setValue(s.includeFolders.join("\n")).onChange((v) => void save({ includeFolders: lines(v, normalizeFolder) })));
    new import_obsidian.Setting(containerEl).setName("Ignore these folders").setDesc("One folder per line. Put templates and archives here so their checkboxes don't show up.").addTextArea((t) => t.setPlaceholder("Templates\nArchive").setValue(s.excludeFolders.join("\n")).onChange((v) => void save({ excludeFolders: lines(v, normalizeFolder) })));
    new import_obsidian.Setting(containerEl).setName("Routine headings").setDesc("One heading per line. Checkboxes under these headings are routines (a daily shutdown list), not tasks.").addTextArea((t) => t.setPlaceholder("Shutdown\nHabits").setValue(s.ignoreHeadings.join("\n")).onChange((v) => void save({ ignoreHeadings: lines(v, headingName) })));
    new import_obsidian.Setting(containerEl).setName("Note types without tasks").setDesc("One `type:` value per line. Checkboxes in these notes are left off the board.").addTextArea((t) => t.setPlaceholder("project-learning").setValue(s.ignoreNoteTypes.join("\n")).onChange((v) => void save({ ignoreNoteTypes: lines(v, (x) => x.trim().toLowerCase()) })));
    new import_obsidian.Setting(containerEl).setName("Projects and task notes").setHeading();
    new import_obsidian.Setting(containerEl).setName("Projects folder").setDesc("Each sub-folder, or note directly inside, counts as one project. Notes with `type: project` anywhere also count.").addText((t) => t.setPlaceholder("Projects").setValue(s.projectsFolder).onChange((v) => void save({ projectsFolder: normalizeFolder(v) })));
    new import_obsidian.Setting(containerEl).setName("Task note tag").setDesc("A note with this tag in its frontmatter (or `type: task`) becomes one card. Its checkboxes become its subtasks.").addText((t) => t.setPlaceholder("task").setValue(s.taskNoteTag).onChange((v) => void save({ taskNoteTag: v.replace(/^#/, "").trim() })));
    new import_obsidian.Setting(containerEl).setName("Task note words").setDesc("What is written into a task note when its status changes. Both kinds are always read.").addDropdown(
      (dd) => dd.addOptions({ tasknotes: NOTE_WORDS.tasknotes.label, workos: NOTE_WORDS.workos.label }).setValue(s.noteVocab).onChange((v) => void save({ noteVocab: v === "workos" ? "workos" : "tasknotes" }))
    );
    new import_obsidian.Setting(containerEl).setName("Momentum").setHeading();
    new import_obsidian.Setting(containerEl).setName("Daily target").setDesc("How many tasks finished makes a good day. Small and reachable works best.").addSlider((sl) => sl.setLimits(1, 10, 1).setValue(s.dailyTarget).setDynamicTooltip().onChange((v) => void save({ dailyTarget: v })));
    new import_obsidian.Setting(containerEl).setName("Celebrate finished tasks").setDesc("A short message and animation when you finish something. Turned off by your system's reduce-motion setting too.").addToggle((t) => t.setValue(s.celebrate).onChange((v) => void save({ celebrate: v })));
    new import_obsidian.Setting(containerEl).setName("Board").setHeading();
    new import_obsidian.Setting(containerEl).setName("Do-now limit").setDesc("The board warns when more tasks than this sit in Do now. Three is a good number.").addSlider((sl) => sl.setLimits(1, 10, 1).setValue(s.wipLimit).setDynamicTooltip().onChange((v) => void save({ wipLimit: v })));
    new import_obsidian.Setting(containerEl).setName("Show done tasks from the last \u2026 days").addSlider((sl) => sl.setLimits(1, 60, 1).setValue(s.doneDays).setDynamicTooltip().onChange((v) => void save({ doneDays: v })));
    new import_obsidian.Setting(containerEl).setName("Quick-add file").setDesc("New tasks from the Add button land here.").addText((t) => t.setPlaceholder("Tasks Inbox.md").setValue(s.inboxFile).onChange((v) => void save({ inboxFile: v.trim() || DEFAULT_SETTINGS.inboxFile })));
    new import_obsidian.Setting(containerEl).setName("Quick-add heading").setDesc("New tasks go under this heading of that file. Leave empty for the end of the file.").addText((t) => t.setPlaceholder("## Next (this week)").setValue(s.inboxHeading).onChange((v) => void save({ inboxHeading: v.trim() })));
    new import_obsidian.Setting(containerEl).setName("Field format").setDesc("How priority and completion date are written into your notes. Both formats are always read.").addDropdown(
      (dd) => dd.addOptions({ dataview: "Dataview: [priority:: high]", emoji: "Tasks emoji: \u23EB \u2705" }).setValue(s.fieldFormat).onChange((v) => void save({ fieldFormat: v === "emoji" ? "emoji" : "dataview" }))
    );
  }
};

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/index.ts
var NO_PROJECT_WORDS = /* @__PURE__ */ new Set(["", "no project", "none", "-", "{{project}}"]);
function fmGet(fm, key) {
  return fm ? fm[key] : void 0;
}
function fmTags(fm) {
  return ((0, import_obsidian2.parseFrontMatterTags)(fm ?? null) ?? []).map((t) => t.replace(/^#/, "").toLowerCase());
}
function buildTree(items, lines, sectionAt) {
  const byLine = /* @__PURE__ */ new Map();
  for (const i of items) byLine.set(i.position.start.line, i);
  const nodes = /* @__PURE__ */ new Map();
  for (const i of items) {
    if (i.task === void 0) continue;
    const line = i.position.start.line;
    const raw = lines[line] ?? "";
    if (isBlankTask(raw)) continue;
    nodes.set(line, { line, raw, text: cleanTitle(raw), status: symbolToStatus(i.task), section: sectionAt(line), children: [] });
  }
  const roots = [];
  for (const [line, node] of [...nodes].sort((a, b) => a[0] - b[0])) {
    let p = byLine.get(line)?.parent ?? -1;
    let parent;
    while (p >= 0 && p < line) {
      parent = nodes.get(p);
      if (parent) break;
      p = byLine.get(p)?.parent ?? -1;
    }
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}
var TaskIndex = class {
  constructor(app, settings) {
    this.app = app;
    this.settings = settings;
    __publicField(this, "state", { status: "loading" });
    __publicField(this, "byFile", /* @__PURE__ */ new Map());
    __publicField(this, "listeners", /* @__PURE__ */ new Set());
    __publicField(this, "generation", 0);
    __publicField(this, "emitSoon", (0, import_obsidian2.debounce)(() => this.emitNow(), 150, true));
  }
  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emitNow() {
    for (const fn of this.listeners) fn();
  }
  tasks() {
    return [...this.byFile.values()].flat();
  }
  async rebuild() {
    const gen = ++this.generation;
    if (this.state.status !== "ready") {
      this.state = { status: "loading" };
      this.emitNow();
    }
    try {
      const s = this.settings();
      const next = /* @__PURE__ */ new Map();
      const files = this.app.vault.getMarkdownFiles().filter((f) => isIncluded(f.path, s));
      await Promise.all(
        files.map(async (f) => {
          const tasks = await this.readFile(f);
          if (tasks.length > 0) next.set(f.path, tasks);
        })
      );
      if (gen !== this.generation) return;
      this.byFile = next;
      this.state = { status: "ready" };
    } catch (err) {
      if (gen !== this.generation) return;
      this.state = { status: "error", message: err instanceof Error ? err.message : String(err) };
    }
    this.emitNow();
  }
  async update(file) {
    if (file.extension !== "md") return;
    if (!isIncluded(file.path, this.settings())) {
      this.remove(file.path);
      return;
    }
    const tasks = await this.readFile(file);
    if (tasks.length > 0) this.byFile.set(file.path, tasks);
    else this.byFile.delete(file.path);
    this.emitSoon();
  }
  remove(path) {
    if (this.byFile.delete(path)) this.emitSoon();
  }
  // ---------- classification ----------
  isProjectNote(fm) {
    const type = fmGet(fm, "type");
    if (typeof type === "string" && type.toLowerCase() === "project") return true;
    const tags = fmTags(fm);
    return tags.includes("project") || tags.includes("type/project");
  }
  isTaskNote(fm) {
    if (this.isProjectNote(fm)) return false;
    const type = fmGet(fm, "type");
    if (typeof type === "string" && type.toLowerCase() === "task") return true;
    const tag = this.settings().taskNoteTag.toLowerCase();
    const tags = fmTags(fm);
    return tag.length > 0 && tags.includes(tag) || tags.includes("type/task");
  }
  /**
   * `Projects/Foo/any/depth.md` → "Foo"; `Projects/Bar.md` → "Bar" (unless it is some other kind of note, such as an
   * index or the recurring-work list); a `type: project` note → its name.
   */
  projectKeyFor(file) {
    const root = this.settings().projectsFolder;
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
    if (root && file.path.startsWith(`${root}/`)) {
      const parts = file.path.slice(root.length + 1).split("/");
      if (parts.length > 1) return parts[0] ?? null;
      return this.isRootProject(file, fm) ? file.basename : null;
    }
    return this.isProjectNote(fm) ? file.basename : null;
  }
  /** A note straight inside the projects folder is a project if it says so, or if it is untyped and not an index. */
  isRootProject(file, fm) {
    if (this.isProjectNote(fm)) return true;
    return fmGet(fm, "type") === void 0 && !/index$/i.test(file.basename);
  }
  linkDest(ref, source) {
    const target = ref.replace(/^\[\[|\]\]$/g, "").split("|")[0]?.split("#")[0]?.trim() ?? "";
    return target ? this.app.metadataCache.getFirstLinkpathDest(target, source) : null;
  }
  /** `project:: [[X]]`, `project: "[[X]]"`, `projects: [...]` (TaskNotes) or plain text. "No project" means none. */
  projectRef(value, source) {
    const first = Array.isArray(value) ? value.find((v) => typeof v === "string") ?? null : value;
    if (typeof first !== "string" || NO_PROJECT_WORDS.has(first.replace(/^\[\[|\]\]$/g, "").trim().toLowerCase())) return null;
    const dest = this.linkDest(first, source);
    if (dest) return this.projectKeyFor(dest) ?? dest.basename;
    return first.replace(/^\[\[|\]\]$/g, "").trim();
  }
  /** A task that links to a project note belongs to that project (handy in daily notes). */
  projectFromText(raw, source) {
    const explicit = inlineField(raw, "project");
    if (explicit) return this.projectRef(explicit, source);
    for (const m of raw.matchAll(/\[\[([^\]|#]+)/g)) {
      const dest = m[1] ? this.app.metadataCache.getFirstLinkpathDest(m[1], source) : null;
      const key = dest ? this.projectKeyFor(dest) : null;
      if (key) return key;
    }
    return null;
  }
  // ---------- reading ----------
  async readFile(file) {
    const cache = this.app.metadataCache.getFileCache(file);
    if (!cache) return [];
    const fm = cache.frontmatter;
    const items = cache.listItems ?? [];
    const hasTasks = items.some((i) => i.task !== void 0);
    const isNote = this.isTaskNote(fm);
    if (!isNote && !hasTasks) return [];
    const s = this.settings();
    const type = fmGet(fm, "type");
    if (!isNote && typeof type === "string" && s.ignoreNoteTypes.includes(type.trim().toLowerCase())) return [];
    const lines = hasTasks ? (await this.app.vault.cachedRead(file)).split(/\r?\n/) : [];
    const fileProject = this.projectKeyFor(file);
    const routine = new Set(s.ignoreHeadings.map((h) => h.toLowerCase()));
    const headings = cache.headings ?? [];
    const sectionAt = (line) => {
      let name = "";
      for (const h of headings) {
        if (h.position.start.line > line) break;
        name = h.heading;
      }
      return headingName(name);
    };
    const roots = buildTree(items, lines, sectionAt).filter((n) => {
      if (!isNote && routine.has(n.section.toLowerCase())) return false;
      const target = isNote ? null : linkOnlyTarget(n.raw);
      const dest = target ? this.app.metadataCache.getFirstLinkpathDest(target, file.path) : null;
      return !(dest && this.isTaskNote(this.app.metadataCache.getFileCache(dest)?.frontmatter));
    });
    if (!isNote && roots.length === 0) return [];
    if (isNote) {
      const title = fmGet(fm, "title");
      return [{
        kind: "note",
        id: file.path,
        path: file.path,
        title: typeof title === "string" && title.trim() ? title : file.basename,
        status: noteValueToStatus(fmGet(fm, "status")),
        priority: priorityFrom(fmGet(fm, "priority")),
        due: dateFrom(fmGet(fm, "due")),
        estMinutes: parseEst(fmGet(fm, "timeEstimate") ?? fmGet(fm, "estimate") ?? fmGet(fm, "est") ?? fmGet(fm, "est_mins")),
        project: this.projectRef(fmGet(fm, "project") ?? fmGet(fm, "projects"), file.path) ?? fileProject,
        completedOn: dateFrom(fmGet(fm, "completedDate") ?? fmGet(fm, "completed") ?? fmGet(fm, "done")),
        subtasks: roots,
        sourceName: file.basename,
        mtime: file.stat.mtime
      }];
    }
    return roots.map((n) => ({
      kind: "inline",
      id: `${file.path}::${n.line}`,
      path: file.path,
      line: n.line,
      raw: n.raw,
      title: n.text,
      status: n.status,
      priority: parsePriority(n.raw),
      due: parseDue(n.raw),
      estMinutes: parseEst(inlineField(n.raw, "est") ?? inlineField(n.raw, "estimate")),
      project: this.projectFromText(n.raw, file.path) ?? fileProject,
      completedOn: parseCompletion(n.raw),
      subtasks: n.children,
      sourceName: file.basename,
      mtime: file.stat.mtime
    }));
  }
  // ---------- projects ----------
  folderNote(folder) {
    let fallback = null;
    for (const c of folder.children) {
      if (!(c instanceof import_obsidian2.TFile) || c.extension !== "md") continue;
      if (c.basename === folder.name) return c.path;
      if (!fallback && this.isProjectNote(this.app.metadataCache.getFileCache(c)?.frontmatter)) fallback = c.path;
    }
    return fallback;
  }
  projects() {
    const s = this.settings();
    const map = /* @__PURE__ */ new Map();
    const ensure = (name, notePath) => {
      const found = map.get(name);
      if (found) {
        if (!found.notePath && notePath) found.notePath = notePath;
        return found;
      }
      const p = { name, notePath, tasks: [] };
      map.set(name, p);
      return p;
    };
    const root = s.projectsFolder ? this.app.vault.getAbstractFileByPath(s.projectsFolder) : null;
    if (root instanceof import_obsidian2.TFolder) {
      for (const c of root.children) {
        if (!isIncluded(c.path, s)) continue;
        if (c instanceof import_obsidian2.TFolder) ensure(c.name, this.folderNote(c));
        else if (c instanceof import_obsidian2.TFile && c.extension === "md" && this.isRootProject(c, this.app.metadataCache.getFileCache(c)?.frontmatter)) ensure(c.basename, c.path);
      }
    }
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (isIncluded(f.path, s) && this.isProjectNote(this.app.metadataCache.getFileCache(f)?.frontmatter)) {
        ensure(this.projectKeyFor(f) ?? f.basename, f.path);
      }
    }
    for (const t of this.tasks()) if (t.project) ensure(t.project, null).tasks.push(t);
    return [...map.values()];
  }
};

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/quick-add.ts
var import_obsidian3 = require("obsidian");
var QuickAddModal = class extends import_obsidian3.Modal {
  constructor(app, onSubmit) {
    super(app);
    this.onSubmit = onSubmit;
  }
  onOpen() {
    this.titleEl.setText("Add a task");
    const form = this.contentEl.createEl("form", { cls: "th-quick" });
    const textLabel = form.createEl("label", { cls: "th-quick-field" });
    textLabel.createSpan({ text: "What needs doing?" });
    const input = textLabel.createEl("input", { type: "text", attr: { name: "task", autocomplete: "off", placeholder: "Call the bank about the loan\u2026", required: "true", "aria-describedby": "th-quick-err" } });
    const priLabel = form.createEl("label", { cls: "th-quick-field" });
    priLabel.createSpan({ text: "Priority" });
    const select = priLabel.createEl("select", { attr: { name: "priority" } });
    for (const p of PRIORITY_CYCLE) select.createEl("option", { value: p, text: PRIORITIES[p].label });
    const err = form.createEl("p", { cls: "th-quick-err", attr: { id: "th-quick-err", role: "alert" } });
    const submit = form.createEl("button", { type: "submit", text: "Add task", cls: "mod-cta" });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) {
        err.setText("Write the task first.");
        input.setAttr("aria-invalid", "true");
        input.focus();
        return;
      }
      const priority = PRIORITY_CYCLE.find((p) => p === select.value) ?? "none";
      submit.disabled = true;
      void this.onSubmit(text, priority).then(() => this.close()).catch((e2) => {
        err.setText(`Could not add the task: ${e2 instanceof Error ? e2.message : String(e2)}`);
        submit.disabled = false;
      });
    });
    window.setTimeout(() => input.focus(), 0);
  }
  onClose() {
    this.contentEl.empty();
  }
};

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/view.ts
var import_obsidian7 = require("obsidian");

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/momentum.ts
var import_obsidian4 = require("obsidian");
var iso = (d) => d.format("YYYY-MM-DD");
var isWeekend = (d) => d.isoWeekday() >= 6;
function momentum(tasks, target, now = (0, import_obsidian4.moment)()) {
  const perDay = /* @__PURE__ */ new Map();
  for (const t of tasks) {
    if (t.status === "done" && t.completedOn) perDay.set(t.completedOn, (perDay.get(t.completedOn) ?? 0) + 1);
  }
  const count = (d) => perDay.get(iso(d)) ?? 0;
  const todayCount = count(now);
  let streak = 0;
  const day = now.clone();
  if (todayCount === 0) day.subtract(1, "day");
  for (let i = 0; i < 3660; i++) {
    const c = count(day);
    if (c > 0) streak += 1;
    else if (!isWeekend(day)) break;
    day.subtract(1, "day");
  }
  const week = [];
  for (let i = 6; i >= 0; i--) {
    const d = now.clone().subtract(i, "days");
    week.push({ date: iso(d), count: count(d) });
  }
  return { today: todayCount, target, streak, streakAtRisk: todayCount === 0 && streak > 0, week };
}
function upNext(tasks, today2) {
  const live = tasks.filter((t) => t.status === "doing" || t.status === "now" || t.status === "open");
  const stage = (t) => t.status === "doing" ? 0 : t.status === "now" ? 1 : t.due !== null && t.due <= today2 ? 2 : 3;
  return [...live].sort(
    (a, b) => stage(a) - stage(b) || PRIORITIES[b.priority].rank - PRIORITIES[a.priority].rank || (a.due ?? "9999").localeCompare(b.due ?? "9999") || (a.estMinutes ?? 999) - (b.estMinutes ?? 999)
  )[0] ?? null;
}
var PRAISE = [
  "Done. One less thing on your mind.",
  "Ticked off. Nice.",
  "That's progress you can see.",
  "Another one down.",
  "Good work. Momentum is building.",
  "Finished. Take a breath, then the next one."
];
function cheer(m) {
  if (m.today === m.target) return `\u{1F3AF} Daily target reached: ${m.today} of ${m.target}. Anything more is a bonus.`;
  const base = PRAISE[Math.floor(Math.random() * PRAISE.length)] ?? PRAISE[0];
  if (m.today < m.target) return `\u2714 ${base} ${m.today} of ${m.target} today.`;
  return `\u2714 ${base} ${m.today} today, ${m.today - m.target} past your target.`;
}

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/tasks-pane.ts
var import_obsidian6 = require("obsidian");

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/confirm.ts
var import_obsidian5 = require("obsidian");
var ConfirmModal = class extends import_obsidian5.Modal {
  constructor(app, heading, body, confirmText, onConfirm) {
    super(app);
    this.heading = heading;
    this.body = body;
    this.confirmText = confirmText;
    this.onConfirm = onConfirm;
    __publicField(this, "decided", false);
  }
  onOpen() {
    this.titleEl.setText(this.heading);
    this.contentEl.createEl("p", { text: this.body });
    const row = this.contentEl.createDiv({ cls: "modal-button-container" });
    const cancel = row.createEl("button", { text: "Cancel" });
    cancel.addEventListener("click", () => this.close());
    const ok = row.createEl("button", { text: this.confirmText, cls: "mod-warning" });
    ok.addEventListener("click", () => {
      this.decided = true;
      this.close();
    });
    window.setTimeout(() => cancel.focus(), 0);
  }
  onClose() {
    this.contentEl.empty();
    if (this.decided) this.onConfirm();
  }
};

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/tasks-pane.ts
var ALL = "__all";
var NO_PROJECT = "__none";
var PAGE = 40;
var DATE2 = /^\d{4}-\d{2}-\d{2}$/;
var GROUPS = [
  { key: "now", label: "Do now", statuses: ["now"] },
  { key: "doing", label: "In progress", statuses: ["doing"] },
  { key: "open", label: "Open", statuses: ["open"] },
  { key: "closed", label: "Done and cancelled", statuses: ["done", "cancelled"] }
];
var stepKey = (path, line) => `${path}::${line}`;
var dayFmt = new Intl.DateTimeFormat(void 0, { day: "numeric", month: "short" });
var formatDay = (iso2) => dayFmt.format(/* @__PURE__ */ new Date(`${iso2}T00:00:00`));
var elapsed = (start) => formatEst(Math.max(0, Math.floor((Date.now() - start) / 6e4)));
function byPriorityThenDue(a, b) {
  const p = PRIORITIES[b.priority].rank - PRIORITIES[a.priority].rank;
  if (p !== 0) return p;
  if (a.due !== b.due) return a.due === null ? 1 : b.due === null ? -1 : a.due.localeCompare(b.due);
  return b.mtime - a.mtime;
}
var isLive = (t) => t.status !== "done" && t.status !== "cancelled";
function stepText(nodes) {
  return nodes.map((n) => `${n.text} ${stepText(n.children)}`).join(" ");
}
var TasksPane = class {
  constructor(host) {
    this.host = host;
    __publicField(this, "selected", ALL);
    __publicField(this, "expanded", /* @__PURE__ */ new Set());
    __publicField(this, "limits", /* @__PURE__ */ new Map());
    __publicField(this, "showClosed", false);
    __publicField(this, "addingProject", false);
    /** The step (path::line) whose "add a step inside" form is open. */
    __publicField(this, "addingUnder", null);
    __publicField(this, "asNote", false);
    __publicField(this, "priority", "none");
    __publicField(this, "due", "");
    /** Typed text survives re-renders (a note changing elsewhere redraws the pane). */
    __publicField(this, "drafts", /* @__PURE__ */ new Map());
    __publicField(this, "errors", /* @__PURE__ */ new Map());
    __publicField(this, "busy", /* @__PURE__ */ new Set());
    __publicField(this, "uid", 0);
  }
  select(project) {
    this.selected = project;
    this.limits.clear();
  }
  render(root, projects, tasks) {
    this.uid = 0;
    const known = new Set(projects.map((p) => p.name));
    if (this.selected !== ALL && this.selected !== NO_PROJECT && !known.has(this.selected)) this.selected = ALL;
    const sorted = [...projects].sort((a, b) => b.tasks.filter(isLive).length - a.tasks.filter(isLive).length || a.name.localeCompare(b.name));
    const wrap = root.createDiv({ cls: "th-tp" });
    this.renderSide(wrap, sorted, tasks);
    this.renderMain(wrap, sorted, tasks);
  }
  // ---------- projects (side) ----------
  scope(tasks, projects) {
    if (this.selected === ALL) return { title: "All tasks", project: null, tasks: [...tasks] };
    if (this.selected === NO_PROJECT) return { title: "Not in a project", project: null, tasks: tasks.filter((t) => t.project === null) };
    const p = projects.find((x) => x.name === this.selected) ?? null;
    return { title: this.selected, project: p, tasks: p ? [...p.tasks] : [] };
  }
  renderSide(wrap, projects, tasks) {
    const side = wrap.createEl("nav", { cls: "th-tp-side", attr: { "aria-label": "Projects" } });
    side.createEl("h3", { cls: "th-tp-side-h", text: "Projects" });
    const list = side.createEl("ul", { cls: "th-tp-plist" });
    const item = (key, label, count, icon) => {
      const li = list.createEl("li");
      const b = li.createEl("button", {
        cls: "th-tp-proj",
        attr: { "data-fk": `tp-proj-${key}`, ...this.selected === key ? { "aria-current": "true" } : {} }
      });
      (0, import_obsidian6.setIcon)(b.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), icon);
      b.createSpan({ cls: "th-tp-proj-name", text: label });
      b.createSpan({ cls: "th-count", text: String(count), attr: { "aria-label": `${count} open` } });
      b.addEventListener("click", () => {
        this.select(key);
        this.addingUnder = null;
        this.host.rerender();
      });
    };
    item(ALL, "All tasks", tasks.filter(isLive).length, "list-checks");
    item(NO_PROJECT, "Not in a project", tasks.filter((t) => t.project === null && isLive(t)).length, "inbox");
    for (const p of projects) item(p.name, p.name, p.tasks.filter(isLive).length, "folder");
    if (this.addingProject) this.renderProjectForm(side);
    else {
      const add = side.createEl("button", { cls: "th-btn th-tp-newproj-btn", attr: { "data-fk": "tp-newproj-open" } });
      (0, import_obsidian6.setIcon)(add.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "folder-plus");
      add.createSpan({ text: "New project" });
      add.addEventListener("click", () => {
        this.addingProject = true;
        this.host.focusAfterRender("tp-newproj");
        this.host.rerender();
      });
    }
  }
  renderProjectForm(side) {
    const key = "tp-newproj";
    const form = side.createEl("form", { cls: "th-tp-form th-tp-newproj" });
    const label = form.createEl("label", { cls: "th-tp-form-field" });
    label.createSpan({ cls: "th-tp-form-label", text: "Project name" });
    const input = this.draftInput(label, key, "Team offsite\u2026");
    const err = this.errorLine(form, key);
    if (err) input.setAttr("aria-describedby", err);
    const row = form.createDiv({ cls: "th-tp-form-row" });
    const ok = row.createEl("button", { type: "submit", cls: "mod-cta th-btn", text: "Create" });
    ok.disabled = this.busy.has(key);
    const cancel = row.createEl("button", { type: "button", cls: "th-btn", text: "Cancel" });
    const close = () => {
      this.addingProject = false;
      this.drafts.delete(key);
      this.errors.delete(key);
      this.host.focusAfterRender("tp-newproj-open");
      this.host.rerender();
    };
    cancel.addEventListener("click", close);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return this.fail(key, "Give the project a name.");
      void this.run(key, async () => {
        const created = await this.host.plugin.writer.createProject(name);
        if (!created) throw new Error("That name has no letters or numbers left once cleaned up.");
        this.addingProject = false;
        this.select(created);
        this.host.focusAfterRender("tp-add");
      });
    });
  }
  // ---------- tasks (main) ----------
  renderMain(wrap, projects, all) {
    const scope = this.scope(all, projects);
    const main = wrap.createEl("section", { cls: "th-tp-main", attr: { "aria-labelledby": "th-tp-title" } });
    const picker = main.createEl("label", { cls: "th-field th-tp-picker" });
    picker.createSpan({ text: "Project", cls: "th-sr-only" });
    const ps = picker.createEl("select", { attr: { "data-fk": "tp-picker" } });
    ps.createEl("option", { value: ALL, text: "All tasks" });
    ps.createEl("option", { value: NO_PROJECT, text: "Not in a project" });
    for (const p of projects) ps.createEl("option", { value: p.name, text: p.name });
    ps.value = this.selected;
    ps.addEventListener("change", () => {
      this.select(ps.value);
      this.host.rerender();
    });
    this.renderHead(main, scope.title, scope.project, scope.tasks);
    this.renderAddTask(main, scope.project);
    const q = this.host.query().trim().toLowerCase();
    const visible = q ? scope.tasks.filter((t) => `${t.title} ${t.sourceName} ${t.project ?? ""} ${stepText(t.subtasks)}`.toLowerCase().includes(q)) : scope.tasks;
    if (scope.tasks.length === 0) {
      main.createEl("p", { cls: "th-empty th-tp-empty", text: scope.project ? `No tasks in ${scope.title} yet. Add the first one above.` : "No tasks here yet. Add one above." });
      return;
    }
    if (visible.length === 0) {
      main.createEl("p", { cls: "th-empty th-tp-empty", text: `Nothing matches \u201C${this.host.query().trim()}\u201D.` });
      return;
    }
    const cur = this.host.timing();
    for (const g of GROUPS) {
      const statuses = g.statuses;
      const items = visible.filter((t) => statuses.includes(t.status));
      if (items.length === 0) continue;
      items.sort(g.key === "closed" ? (a, b) => (b.completedOn ?? "").localeCompare(a.completedOn ?? "") || b.mtime - a.mtime : byPriorityThenDue);
      const section = main.createEl("section", { cls: `th-tp-group th-tp-group-${g.key}` });
      const headId = `th-tp-g-${g.key}`;
      if (g.key === "closed") {
        const h = section.createEl("h4", { cls: "th-tp-group-h" });
        const toggle = h.createEl("button", { cls: "th-tp-fold", attr: { "aria-expanded": String(this.showClosed), "data-fk": "tp-closed" } });
        (0, import_obsidian6.setIcon)(toggle.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), this.showClosed ? "chevron-down" : "chevron-right");
        toggle.createSpan({ text: g.label });
        toggle.createSpan({ cls: "th-count", text: String(items.length) });
        toggle.addEventListener("click", () => {
          this.showClosed = !this.showClosed;
          this.host.rerender();
        });
        if (!this.showClosed) continue;
      } else {
        const h = section.createEl("h4", { cls: "th-tp-group-h", attr: { id: headId } });
        h.createSpan({ text: g.label });
        h.createSpan({ cls: "th-count", text: String(items.length) });
      }
      const limit = this.limits.get(g.key) ?? PAGE;
      const ul = section.createEl("ul", { cls: "th-tp-tasks", attr: g.key === "closed" ? { "aria-label": g.label } : { "aria-labelledby": headId } });
      for (const t of items.slice(0, limit)) this.renderTask(ul, t, scope.project === null && this.selected === ALL, cur);
      if (items.length > limit) {
        const more = section.createEl("button", { cls: "th-more", text: `Show ${Math.min(PAGE, items.length - limit)} more of ${items.length - limit}`, attr: { "data-fk": `tp-more-${g.key}` } });
        more.addEventListener("click", () => {
          this.limits.set(g.key, limit + PAGE);
          this.host.rerender();
        });
      }
    }
  }
  renderHead(main, title, project, tasks) {
    const head = main.createDiv({ cls: "th-tp-head" });
    const titles = head.createDiv({ cls: "th-tp-head-text" });
    titles.createEl("h3", { attr: { id: "th-tp-title" }, text: title });
    const live = tasks.filter((t) => t.status !== "cancelled");
    const done = live.filter((t) => t.status === "done").length;
    const open = live.length - done;
    titles.createEl("p", { cls: "th-tp-counts", text: live.length === 0 ? "No tasks yet" : `${open} to do \xB7 ${done} done` });
    if (live.length > 0) {
      const bar = titles.createDiv({ cls: "th-progress", attr: { role: "progressbar", "aria-label": `${title} progress`, "aria-valuemin": "0", "aria-valuemax": String(live.length), "aria-valuenow": String(done) } });
      bar.createDiv({ cls: "th-progress-fill" }).style.width = `${Math.round(done / live.length * 100)}%`;
    }
    const actions = head.createDiv({ cls: "th-tp-head-actions" });
    const notePath = project?.notePath;
    if (notePath) {
      const open2 = actions.createEl("button", { cls: "th-btn", attr: { "data-fk": "tp-open-project" } });
      (0, import_obsidian6.setIcon)(open2.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "file-text");
      open2.createSpan({ text: "Open project note" });
      open2.addEventListener("click", (e) => void this.host.openAt(notePath, -1, import_obsidian6.Keymap.isModEvent(e)));
    }
    const board = actions.createEl("button", { cls: "th-btn", attr: { "data-fk": "tp-board" } });
    (0, import_obsidian6.setIcon)(board.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "kanban");
    board.createSpan({ text: "On the board" });
    board.addEventListener("click", () => this.host.showOnBoard(this.selected));
  }
  renderAddTask(main, project) {
    const key = "tp-add";
    const s = this.host.plugin.settings;
    const wos = this.host.plugin.workOs();
    const form = main.createEl("form", { cls: "th-tp-form th-tp-addtask" });
    const label = form.createEl("label", { cls: "th-tp-form-field th-tp-addtask-text" });
    label.createSpan({ cls: "th-sr-only", text: project ? `New task in ${project.name}` : "New task" });
    const input = this.draftInput(label, key, project ? `Add a task to ${project.name}\u2026` : "Add a task\u2026");
    const opts = form.createDiv({ cls: "th-tp-form-row" });
    const pri = opts.createEl("label", { cls: "th-field" });
    pri.createSpan({ cls: "th-sr-only", text: "Priority" });
    const prs = pri.createEl("select", { attr: { name: "priority", "data-fk": "tp-add-pri" } });
    for (const p of PRIORITY_CYCLE) prs.createEl("option", { value: p, text: p === "none" ? "No priority" : `${PRIORITIES[p].emoji} ${PRIORITIES[p].label}` });
    prs.value = this.priority;
    prs.addEventListener("change", () => {
      this.priority = PRIORITY_CYCLE.find((p) => p === prs.value) ?? "none";
    });
    const due = opts.createEl("label", { cls: "th-field th-tp-due" });
    due.createSpan({ cls: "th-tp-form-label", text: "Due" });
    const dueInput = due.createEl("input", { type: "date", attr: { name: "due", "data-fk": "tp-add-due" } });
    dueInput.value = this.due;
    dueInput.addEventListener("change", () => {
      this.due = dueInput.value;
    });
    const note = opts.createEl("label", { cls: "th-tp-check" });
    const noteBox = note.createEl("input", { type: "checkbox", attr: { name: "as-note", "data-fk": "tp-add-note", "aria-describedby": "th-tp-add-where" } });
    noteBox.checked = this.asNote;
    note.createSpan({ text: "Own task note" });
    noteBox.addEventListener("change", () => {
      this.asNote = noteBox.checked;
      this.host.rerender();
    });
    const submit = opts.createEl("button", { type: "submit", cls: "mod-cta th-btn", attr: { "data-fk": "tp-add-submit" } });
    (0, import_obsidian6.setIcon)(submit.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "plus");
    submit.createSpan({ text: "Add task" });
    submit.disabled = this.busy.has(key);
    const inbox = s.inboxFile.replace(/\.md$/, "");
    const where = this.asNote ? project ? `Gets its own note in ${project.name}/Tasks${wos?.createTask ? ", from your Task Note template" : ""}.` : `Gets its own note next to ${inbox}.` : project?.notePath ? `Added to the Tasks list in ${project.name}.` : `Added to ${inbox}${s.inboxHeading ? ` under ${s.inboxHeading.replace(/^#+\s*/, "")}` : ""}${project ? `, tagged ${project.name}` : ""}.`;
    form.createEl("p", { cls: "th-tp-hint", text: where, attr: { id: "th-tp-add-where" } });
    const err = this.errorLine(form, key);
    input.setAttr("aria-describedby", err ? `${err} th-tp-add-where` : "th-tp-add-where");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return this.fail(key, "Write the task first.");
      const dueValue = DATE2.test(this.due) ? this.due : null;
      void this.run(key, async () => {
        await this.host.plugin.writer.createTask({ text, priority: this.priority, due: dueValue, project, asNote: this.asNote });
        this.priority = "none";
        this.due = "";
        this.host.focusAfterRender(key);
      });
    });
  }
  renderTask(ul, task, showProject, cur) {
    const timing = this.host.isTiming(task, cur);
    const open = this.expanded.has(task.id);
    const bodyId = `th-tp-body-${this.uid++}`;
    const li = ul.createEl("li", { cls: `th-row th-pri-${task.priority} is-${task.status}${timing ? " is-timing" : ""}${open ? " is-expanded" : ""}` });
    const line = li.createDiv({ cls: "th-row-line" });
    const check = line.createEl("input", {
      type: "checkbox",
      cls: "th-check",
      attr: { "aria-label": `Mark \u201C${task.title}\u201D ${task.status === "done" ? "not done" : "done"}`, "data-fk": `tp-check-${task.id}` }
    });
    check.checked = task.status === "done";
    check.addEventListener("change", () => void this.host.changeStatus(task, check.checked ? "done" : "open"));
    const prog = countSubtasks(task.subtasks);
    const toggle = line.createEl("button", {
      cls: "th-row-toggle",
      attr: { "aria-expanded": String(open), "aria-controls": bodyId, "data-fk": `tp-open-${task.id}` }
    });
    (0, import_obsidian6.setIcon)(toggle.createSpan({ cls: "th-icon th-row-chev", attr: { "aria-hidden": "true" } }), open ? "chevron-down" : "chevron-right");
    if (task.kind === "note") (0, import_obsidian6.setIcon)(toggle.createSpan({ cls: "th-icon th-note-icon", attr: { "aria-label": "Task note" } }), "file-text");
    toggle.createSpan({ cls: "th-row-title", text: task.title });
    if (prog.total > 0) toggle.createSpan({ cls: "th-row-prog", text: `${prog.done}/${prog.total}`, attr: { "aria-label": `${prog.done} of ${prog.total} steps done` } });
    toggle.addEventListener("click", () => {
      if (open) this.expanded.delete(task.id);
      else this.expanded.add(task.id);
      this.host.rerender();
    });
    const meta = line.createDiv({ cls: "th-meta th-row-meta" });
    if (timing && cur) meta.createSpan({ cls: "th-chip th-chip-timing", text: `Timing \xB7 ${elapsed(cur.start)}`, attr: { "data-th-since": String(cur.start) } });
    if (task.status === "now" || task.status === "doing" || task.status === "cancelled") {
      meta.createSpan({ cls: `th-tag th-tag-${task.status}`, text: STATUSES[task.status].label });
    }
    if (task.priority !== "none") meta.createSpan({ cls: `th-chip th-chip-pri th-pri-${task.priority}`, text: PRIORITIES[task.priority].label });
    if (task.due) {
      const today2 = (0, import_obsidian6.moment)().format("YYYY-MM-DD");
      const overdue = task.due < today2 && isLive(task);
      meta.createSpan({ cls: `th-chip${overdue ? " th-chip-overdue" : ""}`, text: overdue ? `Overdue \xB7 ${formatDay(task.due)}` : task.due === today2 ? "Due today" : `Due ${formatDay(task.due)}` });
    }
    if (task.estMinutes) meta.createSpan({ cls: "th-chip", text: `\u23F1 ${formatEst(task.estMinutes)}` });
    if (showProject && task.project) meta.createSpan({ cls: "th-chip th-chip-project", text: task.project });
    const actions = line.createDiv({ cls: "th-row-actions" });
    const wos = this.host.plugin.workOs();
    if (wos && isLive(task)) {
      const play = actions.createEl("button", {
        cls: `th-btn th-icon-btn th-play${timing ? " is-on" : ""}`,
        attr: { "aria-label": timing ? `Stop the timer on ${task.title}` : `Start the timer on ${task.title}`, "data-fk": `tp-play-${task.id}` }
      });
      (0, import_obsidian6.setIcon)(play, timing ? "square" : "play");
      play.addEventListener("click", () => void (timing ? wos.stop() : this.host.startTask(task)));
    }
    const more = actions.createEl("button", { cls: "th-btn th-icon-btn", attr: { "aria-label": `More for ${task.title}`, "aria-haspopup": "menu", "data-fk": `tp-more-${task.id}` } });
    (0, import_obsidian6.setIcon)(more, "more-horizontal");
    more.addEventListener("click", () => this.taskMenu(more, task));
    if (!open) return;
    const body = li.createDiv({ cls: "th-row-body", attr: { id: bodyId } });
    if (task.subtasks.length === 0) body.createEl("p", { cls: "th-tp-hint", text: "No steps yet. Break it down: the first step should take under 10 minutes." });
    else if (task.kind === "note") this.renderNoteSteps(body, task);
    else this.renderSteps(body, task.path, task.subtasks, task.title);
    this.renderAddStep(body, task);
  }
  /** A task note's checkboxes, under the headings they sit in (Understand, Plan, Check…). */
  renderNoteSteps(body, task) {
    const bySection = /* @__PURE__ */ new Map();
    for (const n of task.subtasks) {
      const list = bySection.get(n.section) ?? [];
      list.push(n);
      bySection.set(n.section, list);
    }
    for (const [section, nodes] of bySection) {
      if (section) body.createEl("p", { cls: "th-tp-section", text: section });
      this.renderSteps(body, task.path, nodes, section || task.title);
    }
  }
  renderSteps(parent, path, nodes, under2) {
    const ul = parent.createEl("ul", { cls: "th-steps", attr: { "aria-label": `Steps of ${under2}` } });
    for (const n of nodes) {
      const key = stepKey(path, n.line);
      const li = ul.createEl("li", { cls: `th-step is-${n.status}` });
      const row = li.createDiv({ cls: "th-step-line" });
      const id = `th-tp-step-${this.uid++}`;
      const cb = row.createEl("input", { type: "checkbox", attr: { id, "data-fk": `tp-step-${key}` } });
      cb.checked = n.status === "done";
      cb.addEventListener("change", () => void this.host.plugin.writer.setSubtaskStatus(path, n.line, n.raw, cb.checked ? "done" : "open"));
      row.createEl("label", { cls: "th-step-text", text: n.text, attr: { for: id } });
      if (n.status === "now" || n.status === "doing" || n.status === "cancelled") row.createSpan({ cls: `th-tag th-tag-${n.status}`, text: STATUSES[n.status].label });
      const more = row.createEl("button", { cls: "th-btn th-icon-btn th-step-more", attr: { "aria-label": `More for step ${n.text}`, "aria-haspopup": "menu", "data-fk": `tp-stepmore-${key}` } });
      (0, import_obsidian6.setIcon)(more, "more-horizontal");
      more.addEventListener("click", () => this.stepMenu(more, path, n));
      if (this.addingUnder === key) this.renderAddInside(li, path, n);
      if (n.children.length > 0) this.renderSteps(li, path, n.children, n.text);
    }
  }
  renderAddStep(body, task) {
    const key = `tp-addstep-${task.id}`;
    const form = body.createEl("form", { cls: "th-tp-form th-tp-addstep" });
    const label = form.createEl("label", { cls: "th-tp-form-field" });
    label.createSpan({ cls: "th-sr-only", text: `New step for ${task.title}` });
    const input = this.draftInput(label, key, "Add a step\u2026");
    const ok = form.createEl("button", { type: "submit", cls: "th-btn", attr: { "aria-label": `Add the step to ${task.title}` } });
    (0, import_obsidian6.setIcon)(ok.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "plus");
    ok.createSpan({ text: "Add step" });
    ok.disabled = this.busy.has(key);
    if (task.kind === "note") form.createEl("p", { cls: "th-tp-hint", text: "Goes under Plan \u2192 Steps in the task note." });
    const err = this.errorLine(form, key);
    if (err) input.setAttr("aria-describedby", err);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return this.fail(key, "Write the step first.");
      void this.run(key, async () => {
        if (!await this.host.plugin.writer.addSubtask(task, text)) throw new Error("The note changed before the step could be added. Try again.");
        this.host.focusAfterRender(key);
      });
    });
  }
  renderAddInside(li, path, n) {
    const key = `tp-inside-${stepKey(path, n.line)}`;
    const form = li.createEl("form", { cls: "th-tp-form th-tp-addstep th-tp-inside" });
    const label = form.createEl("label", { cls: "th-tp-form-field" });
    label.createSpan({ cls: "th-sr-only", text: `New step inside ${n.text}` });
    const input = this.draftInput(label, key, `Step inside \u201C${n.text}\u201D\u2026`);
    const ok = form.createEl("button", { type: "submit", cls: "th-btn", text: "Add" });
    ok.disabled = this.busy.has(key);
    const cancel = form.createEl("button", { type: "button", cls: "th-btn", text: "Cancel" });
    const close = () => {
      this.addingUnder = null;
      this.drafts.delete(key);
      this.errors.delete(key);
      this.host.focusAfterRender(`tp-stepmore-${stepKey(path, n.line)}`);
      this.host.rerender();
    };
    cancel.addEventListener("click", close);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
    });
    const err = this.errorLine(form, key);
    if (err) input.setAttr("aria-describedby", err);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return this.fail(key, "Write the step first.");
      void this.run(key, async () => {
        if (!await this.host.plugin.writer.addChild(path, n.line, n.raw, text)) throw new Error("The note changed before the step could be added. Try again.");
        this.addingUnder = null;
      });
    });
  }
  // ---------- menus ----------
  statusItems(menu, current, set) {
    for (const s of STATUS_ORDER) {
      menu.addItem((i) => i.setTitle(STATUSES[s].label).setChecked(s === current).onClick(() => {
        if (s !== current) set(s);
      }));
    }
  }
  taskMenu(button, task) {
    const menu = new import_obsidian6.Menu();
    this.statusItems(menu, task.status, (s) => void this.host.changeStatus(task, s));
    menu.addSeparator();
    menu.addItem((i) => i.setTitle("Priority: " + PRIORITIES[task.priority].label).setIcon("flag").setDisabled(true));
    for (const p of PRIORITY_CYCLE) {
      if (p === task.priority) continue;
      menu.addItem((i) => i.setTitle(p === "none" ? "Clear priority" : `Make it ${PRIORITIES[p].label.toLowerCase()}`).onClick(() => void this.host.plugin.writer.setPriority(task, p)));
    }
    menu.addSeparator();
    menu.addItem((i) => i.setTitle("Add a step").setIcon("list-plus").onClick(() => {
      this.expanded.add(task.id);
      this.host.focusAfterRender(`tp-addstep-${task.id}`);
      this.host.rerender();
    }));
    menu.addItem((i) => i.setTitle(task.kind === "note" ? "Open task note" : `Open in ${task.sourceName}`).setIcon("file-text").onClick(() => void this.host.openAt(task.path, task.kind === "inline" ? task.line : -1, false)));
    if (task.kind === "inline") {
      menu.addItem((i) => i.setTitle("Delete task").setIcon("trash-2").onClick(() => this.confirmRemove(task.title, task.path, task.line, task.raw, countSubtasks(task.subtasks).total, task.sourceName)));
    }
    this.showMenu(menu, button);
  }
  stepMenu(button, path, n) {
    const menu = new import_obsidian6.Menu();
    this.statusItems(menu, n.status, (s) => void this.host.plugin.writer.setSubtaskStatus(path, n.line, n.raw, s));
    menu.addSeparator();
    menu.addItem((i) => i.setTitle("Add a step inside").setIcon("list-plus").onClick(() => {
      this.addingUnder = stepKey(path, n.line);
      this.host.focusAfterRender(`tp-inside-${stepKey(path, n.line)}`);
      this.host.rerender();
    }));
    menu.addItem((i) => i.setTitle("Open in note").setIcon("file-text").onClick(() => void this.host.openAt(path, n.line, false)));
    const name = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, "");
    menu.addItem((i) => i.setTitle("Delete step").setIcon("trash-2").onClick(() => this.confirmRemove(n.text, path, n.line, n.raw, countSubtasks(n.children).total, name)));
    this.showMenu(menu, button);
  }
  showMenu(menu, button) {
    const r = button.getBoundingClientRect();
    menu.showAtPosition({ x: r.left, y: r.bottom });
  }
  confirmRemove(title, path, line, raw, nested, source) {
    const extra = nested > 0 ? ` and the ${nested} step${nested === 1 ? "" : "s"} under it` : "";
    new ConfirmModal(this.host.plugin.app, "Delete from the note?", `\u201C${title}\u201D${extra} will be removed from ${source}. Undo with Ctrl+Z in that note.`, "Delete", () => {
      void this.host.plugin.writer.removeLine(path, line, raw).then((ok) => {
        if (ok) new import_obsidian6.Notice(`Deleted \u201C${title}\u201D`);
      });
    }).open();
  }
  // ---------- form plumbing ----------
  draftInput(parent, key, placeholder) {
    const input = parent.createEl("input", { type: "text", attr: { name: key, placeholder, autocomplete: "off", enterkeyhint: "done", "data-fk": key } });
    input.value = this.drafts.get(key) ?? "";
    if (this.errors.has(key)) input.setAttr("aria-invalid", "true");
    input.addEventListener("input", () => {
      this.drafts.set(key, input.value);
      if (this.errors.delete(key)) {
        input.removeAttribute("aria-invalid");
        parent.closest("form")?.querySelector(".th-tp-err")?.empty();
      }
    });
    return input;
  }
  /** The error line under a form; returns its id when there is an error to point at. */
  errorLine(form, key) {
    const id = `th-tp-err-${this.uid++}`;
    const msg = this.errors.get(key) ?? "";
    form.createEl("p", { cls: "th-tp-err", text: msg, attr: { id, role: "alert" } });
    return msg ? id : null;
  }
  fail(key, message) {
    this.errors.set(key, message);
    this.host.focusAfterRender(key);
    this.host.rerender();
  }
  async run(key, work) {
    this.busy.add(key);
    this.errors.delete(key);
    this.host.rerender();
    try {
      await work();
      this.drafts.delete(key);
    } catch (e) {
      this.errors.set(key, e instanceof Error ? e.message : String(e));
      this.host.focusAfterRender(key);
    } finally {
      this.busy.delete(key);
      this.host.rerender();
    }
  }
};

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/view.ts
var elapsed2 = (start) => formatEst(Math.max(0, Math.floor((Date.now() - start) / 6e4)));
var weekday = new Intl.DateTimeFormat(void 0, { weekday: "short" });
var dayName = (iso2) => weekday.format(/* @__PURE__ */ new Date(`${iso2}T00:00:00`));
var VIEW_TYPE = "task-hub-board";
var PAGE2 = 40;
var EMPTY_HINT = {
  open: "Nothing open. Write - [ ] in any note and it shows up here.",
  now: "Nothing to do now. Drag up to a few tasks here, or set their status to Do now.",
  doing: "Nothing in progress.",
  done: "Nothing finished yet. Your first win lands here."
};
var dayFmt2 = new Intl.DateTimeFormat(void 0, { day: "numeric", month: "short" });
var formatDay2 = (iso2) => dayFmt2.format(/* @__PURE__ */ new Date(`${iso2}T00:00:00`));
function byPriorityThenDue2(a, b) {
  const p = PRIORITIES[b.priority].rank - PRIORITIES[a.priority].rank;
  if (p !== 0) return p;
  if (a.due !== b.due) return a.due === null ? 1 : b.due === null ? -1 : a.due.localeCompare(b.due);
  return b.mtime - a.mtime;
}
var TaskHubView = class extends import_obsidian7.ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    __publicField(this, "mode", "tasks");
    __publicField(this, "mobileCol", "now");
    __publicField(this, "filters", { query: "", project: ALL, priority: ALL });
    __publicField(this, "expanded", /* @__PURE__ */ new Set());
    __publicField(this, "limits", /* @__PURE__ */ new Map());
    __publicField(this, "unsubscribe", null);
    __publicField(this, "renderSoon", (0, import_obsidian7.debounce)(() => this.render(), 150, true));
    /** Tasks finished today at the last render; a rise means something was just finished (here or in a note). */
    __publicField(this, "prevToday", null);
    __publicField(this, "cheerText", "");
    __publicField(this, "justFinished", false);
    __publicField(this, "focusNext", null);
    __publicField(this, "pane");
    const host = {
      plugin,
      rerender: () => this.render(),
      focusAfterRender: (key) => {
        this.focusNext = key;
      },
      query: () => this.filters.query,
      timing: () => this.timing(),
      isTiming: (t, cur) => this.isTiming(t, cur),
      startTask: (t) => this.startTask(t),
      changeStatus: (t, next) => this.changeStatus(t, next),
      openAt: (path, line, pane) => this.openPath(path, line, pane),
      showOnBoard: (project) => this.showProject(project)
    };
    this.pane = new TasksPane(host);
  }
  getViewType() {
    return VIEW_TYPE;
  }
  getDisplayText() {
    return "Task Hub";
  }
  getIcon() {
    return "kanban";
  }
  async onOpen() {
    this.unsubscribe = this.plugin.index.onChange(() => this.render());
    const events = this.app.workspace;
    this.registerEvent(events.on(TIMER_EVENT, () => this.renderSoon()));
    this.registerInterval(window.setInterval(() => this.tickTimers(), 2e4));
    this.render();
  }
  tickTimers() {
    this.contentEl.querySelectorAll("[data-th-since]").forEach((el) => {
      const since = Number(el.dataset["thSince"]);
      if (Number.isFinite(since)) el.setText(`Timing \xB7 ${elapsed2(since)}`);
    });
  }
  async onClose() {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }
  /** Show one project's tasks and their steps. */
  showTasks(name) {
    this.pane.select(name);
    this.mode = "tasks";
    this.render();
  }
  /** Show the board filtered to one project (used by the command palette and project cards). */
  showProject(name) {
    this.filters = { ...this.filters, project: name };
    this.mode = "board";
    this.render();
  }
  // ---------- render root ----------
  render() {
    const root = this.contentEl;
    const active = document.activeElement;
    const keepFocus = active instanceof HTMLElement && root.contains(active) ? active.dataset["fk"] : void 0;
    const caret = active instanceof HTMLInputElement ? active.selectionStart : null;
    const scroll = root.scrollTop;
    root.empty();
    root.addClass("th-root");
    const state = this.plugin.index.state;
    switch (state.status) {
      case "loading":
        this.renderSkeleton(root);
        break;
      case "error": {
        const box = root.createDiv({ cls: "th-message", attr: { role: "alert" } });
        box.createEl("p", { text: `Task Hub couldn't read your vault: ${state.message}` });
        const retry = box.createEl("button", { text: "Try again", cls: "mod-cta" });
        retry.addEventListener("click", () => void this.plugin.index.rebuild());
        break;
      }
      case "ready":
        this.renderReady(root);
        break;
      default:
        assertNever(state);
    }
    root.scrollTop = scroll;
    const want = this.focusNext ?? keepFocus;
    this.focusNext = null;
    if (want) {
      const el = root.querySelector(`[data-fk="${CSS.escape(want)}"]`);
      el?.focus();
      if (el instanceof HTMLInputElement && el.type === "text" && caret !== null && want === keepFocus) el.setSelectionRange(caret, caret);
    }
  }
  renderSkeleton(root) {
    root.createEl("p", { cls: "th-sr-only", text: "Loading tasks\u2026", attr: { role: "status" } });
    const board = root.createDiv({ cls: "th-board", attr: { "aria-hidden": "true" } });
    for (let c = 0; c < BOARD_COLUMNS.length; c++) {
      const col = board.createDiv({ cls: "th-col" });
      col.createDiv({ cls: "th-skel th-skel-head" });
      for (let i = 0; i < 3; i++) col.createDiv({ cls: "th-skel th-skel-card" });
    }
  }
  renderReady(root) {
    const tasks = this.plugin.index.tasks();
    const projects = this.plugin.index.projects();
    this.renderToolbar(root, projects);
    if (tasks.length === 0 && projects.length === 0 && this.mode !== "tasks") {
      const box = root.createDiv({ cls: "th-message" });
      box.createEl("h3", { text: "No tasks found" });
      box.createEl("p", { text: "Write - [ ] something in any note, or check which folders Task Hub is allowed to read." });
      const btn = box.createEl("button", { text: "Open Task Hub settings", cls: "mod-cta" });
      btn.addEventListener("click", () => this.plugin.openSettings());
      return;
    }
    switch (this.mode) {
      case "tasks":
        this.pane.render(root, projects, tasks);
        break;
      case "board":
        this.renderMomentum(root, tasks);
        this.renderBoard(root, tasks);
        break;
      case "projects":
        this.renderProjects(root, projects, tasks);
        break;
      default:
        assertNever(this.mode);
    }
  }
  // ---------- toolbar ----------
  renderToolbar(root, projects) {
    root.createEl("h2", { cls: "th-sr-only", text: this.mode === "tasks" ? "Tasks" : this.mode === "board" ? "Task board" : "Projects" });
    const bar = root.createDiv({ cls: "th-toolbar" });
    const tabs = bar.createDiv({ cls: "th-tabs", attr: { role: "group", "aria-label": "View" } });
    for (const [mode, label, icon] of [["tasks", "Tasks", "list-tree"], ["board", "Board", "kanban"], ["projects", "Projects", "folder-kanban"]]) {
      const b = tabs.createEl("button", { cls: "th-tab", attr: { "aria-pressed": String(this.mode === mode), "data-fk": `tab-${mode}` } });
      (0, import_obsidian7.setIcon)(b.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), icon);
      b.createSpan({ text: label });
      b.addEventListener("click", () => {
        this.mode = mode;
        this.render();
      });
    }
    if (this.mode !== "projects") {
      const search = bar.createEl("label", { cls: "th-field th-search" });
      search.createSpan({ text: "Search tasks", cls: "th-sr-only" });
      const input = search.createEl("input", { type: "search", attr: { placeholder: this.mode === "tasks" ? "Search tasks and steps\u2026" : "Search\u2026", autocomplete: "off", "data-fk": "search" } });
      input.value = this.filters.query;
      input.addEventListener("input", () => {
        this.filters = { ...this.filters, query: input.value };
        this.renderSoon();
      });
    }
    if (this.mode === "board") {
      const proj = bar.createEl("label", { cls: "th-field" });
      proj.createSpan({ text: "Project", cls: "th-sr-only" });
      const ps = proj.createEl("select", { attr: { "data-fk": "filter-project" } });
      ps.createEl("option", { value: ALL, text: "All projects" });
      ps.createEl("option", { value: NO_PROJECT, text: "No project" });
      for (const p of [...projects].sort((a, b) => a.name.localeCompare(b.name))) ps.createEl("option", { value: p.name, text: p.name });
      ps.value = this.filters.project;
      ps.addEventListener("change", () => {
        this.filters = { ...this.filters, project: ps.value };
        this.render();
      });
      const pri = bar.createEl("label", { cls: "th-field" });
      pri.createSpan({ text: "Priority", cls: "th-sr-only" });
      const prs = pri.createEl("select", { attr: { "data-fk": "filter-priority" } });
      prs.createEl("option", { value: ALL, text: "Any priority" });
      for (const p of PRIORITY_CYCLE) prs.createEl("option", { value: p, text: PRIORITIES[p].label });
      prs.value = this.filters.priority;
      prs.addEventListener("change", () => {
        const v = PRIORITY_CYCLE.find((p) => p === prs.value) ?? ALL;
        this.filters = { ...this.filters, priority: v };
        this.render();
      });
    }
    const actions = bar.createDiv({ cls: "th-actions" });
    const add = actions.createEl("button", { cls: "mod-cta th-btn", attr: { "data-fk": "add" } });
    (0, import_obsidian7.setIcon)(add.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "plus");
    add.createSpan({ text: "Add task" });
    add.addEventListener("click", () => {
      if (this.mode !== "tasks") return this.plugin.openQuickAdd();
      this.focusNext = "tp-add";
      this.render();
    });
    const rescan = actions.createEl("button", { cls: "th-btn th-icon-btn", attr: { "aria-label": "Rescan vault", "data-fk": "rescan" } });
    (0, import_obsidian7.setIcon)(rescan, "refresh-cw");
    rescan.addEventListener("click", () => void this.plugin.index.rebuild());
  }
  // ---------- momentum: small wins made visible ----------
  timing() {
    return this.plugin.workOs()?.current() ?? null;
  }
  isTiming(t, cur) {
    if (!cur) return false;
    return t.kind === "note" ? cur.path === t.path : cur.label === t.title;
  }
  renderMomentum(root, tasks) {
    const s = this.plugin.settings;
    const m = momentum(tasks, s.dailyTarget);
    if (this.prevToday !== null && m.today > this.prevToday && s.celebrate) {
      this.cheerText = cheer(m);
      this.justFinished = true;
    }
    this.prevToday = m.today;
    const box = root.createEl("section", { cls: "th-momentum", attr: { "aria-label": "Momentum" } });
    const goal = box.createDiv({ cls: `th-m-goal${m.today >= m.target ? " is-met" : ""}` });
    const shown = Math.min(Math.max(m.target, m.today), 10);
    const pips = goal.createDiv({ cls: "th-pips", attr: { role: "img", "aria-label": `${m.today} of ${m.target} tasks done today` } });
    for (let i = 0; i < shown; i++) {
      const filled = i < m.today;
      const pop = filled && i === Math.min(m.today, shown) - 1 && this.justFinished;
      pips.createSpan({ cls: `th-pip${filled ? " is-on" : ""}${i >= m.target ? " is-bonus" : ""}${pop ? " is-new" : ""}` });
    }
    goal.createEl("p", {
      cls: "th-m-label",
      text: m.today === 0 ? `0 of ${m.target} today \xB7 start with one small task` : m.today >= m.target ? `${m.today} done today \xB7 target reached \u{1F3AF}` : `${m.today} of ${m.target} done today`
    });
    const streak = box.createEl("p", { cls: `th-m-streak${m.streakAtRisk ? " is-risk" : ""}` });
    streak.setText(
      m.streak === 0 ? "Finish one task to start a streak" : m.streakAtRisk ? `\u{1F525} ${m.streak}-day streak \xB7 finish one today to keep it` : `\u{1F525} ${m.streak}-day streak`
    );
    const max = Math.max(1, ...m.week.map((d) => d.count));
    const total = m.week.reduce((a, d) => a + d.count, 0);
    const week = box.createDiv({
      cls: "th-m-week",
      attr: { role: "img", "aria-label": `Last 7 days: ${m.week.map((d) => `${dayName(d.date)} ${d.count}`).join(", ")}. ${total} in all.` }
    });
    for (const d of m.week) {
      const col = week.createDiv({ cls: "th-m-day" });
      const bar = col.createDiv({ cls: `th-m-bar${d.count > 0 ? " is-on" : ""}` });
      bar.style.height = `${Math.round(d.count / max * 100)}%`;
      col.createSpan({ cls: "th-m-dayname", text: dayName(d.date).slice(0, 2), attr: { "aria-hidden": "true" } });
    }
    week.createSpan({ cls: "th-m-weektotal", text: `${total} this week` });
    this.renderNext(box, tasks);
    const live = box.createEl("p", { cls: "th-m-cheer", attr: { role: "status", "aria-live": "polite" } });
    if (this.justFinished && this.cheerText) live.setText(this.cheerText);
    this.justFinished = false;
  }
  /** One clear next move: what is being timed, or the single task suggested next. */
  renderNext(box, tasks) {
    const wos = this.plugin.workOs();
    const cur = this.timing();
    const next = box.createDiv({ cls: "th-m-next" });
    if (cur) {
      next.addClass("is-timing");
      next.createSpan({ cls: "th-label", text: "Working on" });
      next.createEl("strong", { text: cur.label || cur.title });
      next.createSpan({ cls: "th-chip th-chip-timing", text: `Timing \xB7 ${elapsed2(cur.start)}`, attr: { "data-th-since": String(cur.start) } });
      if (cur.intent) next.createEl("p", { cls: "th-m-intent", text: `\u{1F3AF} Intention: ${cur.intent}` });
      const stop = next.createEl("button", { cls: "th-btn", attr: { "aria-label": "Stop the timer" } });
      (0, import_obsidian7.setIcon)(stop.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "square");
      stop.createSpan({ text: "Stop" });
      stop.addEventListener("click", () => void wos?.stop());
      return;
    }
    const t = upNext(tasks, (0, import_obsidian7.moment)().format("YYYY-MM-DD"));
    if (!t) {
      next.createSpan({ cls: "th-label", text: "All clear. Nothing open." });
      return;
    }
    next.createSpan({ cls: "th-label", text: "Up next" });
    const title = next.createEl("button", { cls: "th-title th-m-next-title", text: t.title, attr: { title: `Open ${t.sourceName}` } });
    title.addEventListener("click", (e) => void this.openTask(t, import_obsidian7.Keymap.isModEvent(e)));
    if (t.estMinutes) next.createSpan({ cls: "th-chip", text: `\u23F1 ${formatEst(t.estMinutes)}` });
    if (wos) {
      const go = next.createEl("button", { cls: "mod-cta th-btn", attr: { "aria-label": `Start the timer on ${t.title}` } });
      (0, import_obsidian7.setIcon)(go.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "play");
      go.createSpan({ text: "Start" });
      go.addEventListener("click", () => void this.startTask(t));
    } else if (t.status === "open") {
      const now = next.createEl("button", { cls: "th-btn", text: "Move to Do now" });
      now.addEventListener("click", () => void this.changeStatus(t, "now"));
    }
  }
  /** Starting is the hard part: one click from intention to a running timer, and the card moves to In progress. */
  async startTask(t) {
    const wos = this.plugin.workOs();
    if (!wos) return;
    if (t.kind === "inline" && (t.status === "open" || t.status === "now")) await this.plugin.writer.setStatus(t, "doing");
    await wos.start(t.kind === "note" ? t.path : null, t.kind === "note" ? "" : t.title);
  }
  async changeStatus(t, next) {
    const before = t.status;
    const result = await this.plugin.writer.setStatus(t, next);
    if (result !== "applied" || next !== "done") return;
    const frag = createFragment((f) => {
      f.createSpan({ text: `\u2714 \u201C${t.title}\u201D done. ` });
      const undo = f.createEl("button", { text: "Undo" });
      undo.addEventListener("click", () => {
        const fresh = this.plugin.index.tasks().find((x) => x.id === t.id);
        if (fresh) void this.plugin.writer.setStatus(fresh, before);
        notice.hide();
      });
    });
    const notice = new import_obsidian7.Notice(frag, 6e3);
  }
  // ---------- board ----------
  matches(t) {
    const f = this.filters;
    if (f.project === NO_PROJECT ? t.project !== null : f.project !== ALL && t.project !== f.project) return false;
    if (f.priority !== ALL && t.priority !== f.priority) return false;
    const q = f.query.trim().toLowerCase();
    if (q && !`${t.title} ${t.sourceName} ${t.project ?? ""}`.toLowerCase().includes(q)) return false;
    return true;
  }
  renderBoard(root, all) {
    const s = this.plugin.settings;
    const cutoff = (0, import_obsidian7.moment)().subtract(s.doneDays, "days");
    const cutoffIso = cutoff.format("YYYY-MM-DD");
    const today2 = (0, import_obsidian7.moment)().format("YYYY-MM-DD");
    const byId = new Map(all.map((t) => [t.id, t]));
    const visible = all.filter((t) => this.matches(t));
    const columnItems = (col) => {
      const items = visible.filter((t) => t.status === col);
      if (col !== "done") return items.sort(byPriorityThenDue2);
      return items.filter((t) => t.completedOn ? t.completedOn >= cutoffIso : t.mtime >= cutoff.valueOf()).sort((a, b) => (b.completedOn ?? "").localeCompare(a.completedOn ?? "") || b.mtime - a.mtime);
    };
    const byCol = new Map(BOARD_COLUMNS.map((c) => [c, columnItems(c)]));
    const nav = root.createDiv({ cls: "th-colnav", attr: { role: "group", "aria-label": "Column" } });
    for (const col of BOARD_COLUMNS) {
      const b = nav.createEl("button", { cls: `th-colnav-btn th-colnav-${col}`, attr: { "aria-pressed": String(this.mobileCol === col), "data-fk": `colnav-${col}` } });
      b.createSpan({ text: STATUSES[col].label });
      b.createSpan({ cls: "th-count", text: String(byCol.get(col)?.length ?? 0) });
      b.addEventListener("click", () => {
        this.mobileCol = col;
        this.render();
      });
    }
    const board = root.createDiv({ cls: "th-board" });
    for (const col of BOARD_COLUMNS) {
      const items = byCol.get(col) ?? [];
      const section = board.createEl("section", {
        cls: `th-col th-col-${col}${this.mobileCol === col ? " is-current" : ""}`,
        attr: { "aria-labelledby": `th-h-${col}` }
      });
      const head = section.createDiv({ cls: "th-col-head" });
      const h = head.createEl("h3", { attr: { id: `th-h-${col}` } });
      h.createSpan({ text: col === "done" ? `Done \xB7 last ${s.doneDays} days` : STATUSES[col].label });
      h.createSpan({ cls: "th-count", text: String(items.length) });
      const est = items.reduce((sum, t) => sum + (t.estMinutes ?? 0), 0);
      if (est > 0 && col !== "done") head.createSpan({ cls: "th-col-est", text: `\u2248 ${formatEst(est)}` });
      if (col === "now" && items.length > s.wipLimit) {
        head.createEl("p", { cls: "th-warn", text: `Over your limit: ${items.length} of ${s.wipLimit}. Move some back to Open.`, attr: { role: "status" } });
      }
      section.addEventListener("dragover", (e) => {
        e.preventDefault();
        section.addClass("is-drop");
      });
      section.addEventListener("dragleave", (e) => {
        if (!(e.relatedTarget instanceof Node) || !section.contains(e.relatedTarget)) section.removeClass("is-drop");
      });
      section.addEventListener("drop", (e) => {
        e.preventDefault();
        section.removeClass("is-drop");
        const task = byId.get(e.dataTransfer?.getData("text/plain") ?? "");
        if (task && task.status !== col) void this.changeStatus(task, col);
      });
      const list = section.createDiv({ cls: "th-cards" });
      if (items.length === 0) {
        list.createEl("p", { cls: "th-empty", text: EMPTY_HINT[col] });
        continue;
      }
      const limit = this.limits.get(col) ?? PAGE2;
      const cur = this.timing();
      for (const t of items.slice(0, limit)) this.renderCard(list, t, today2, cur);
      if (items.length > limit) {
        const more = section.createEl("button", { cls: "th-more", text: `Show ${Math.min(PAGE2, items.length - limit)} more of ${items.length - limit}`, attr: { "data-fk": `more-${col}` } });
        more.addEventListener("click", () => {
          this.limits.set(col, limit + PAGE2);
          this.render();
        });
      }
    }
  }
  renderCard(parent, task, today2, cur) {
    const timing = this.isTiming(task, cur);
    const card = parent.createEl("article", {
      cls: `th-card th-pri-${task.priority} is-${task.status}${timing ? " is-timing" : ""}`,
      attr: { draggable: String(!import_obsidian7.Platform.isMobile) }
    });
    card.addEventListener("dragstart", (e) => {
      e.dataTransfer?.setData("text/plain", task.id);
      card.addClass("is-dragging");
    });
    card.addEventListener("dragend", () => card.removeClass("is-dragging"));
    const head = card.createDiv({ cls: "th-card-head" });
    const check = head.createEl("input", {
      type: "checkbox",
      cls: "th-check",
      attr: { "aria-label": `Mark \u201C${task.title}\u201D ${task.status === "done" ? "not done" : "done"}`, "data-fk": `check-${task.id}` }
    });
    check.checked = task.status === "done";
    check.addEventListener("change", () => void this.changeStatus(task, check.checked ? "done" : "open"));
    const title = head.createEl("button", { cls: "th-title", attr: { "data-fk": `open-${task.id}`, title: `Open ${task.sourceName}` } });
    if (task.kind === "note") (0, import_obsidian7.setIcon)(title.createSpan({ cls: "th-icon th-note-icon", attr: { "aria-label": "Task note" } }), "file-text");
    title.createSpan({ text: task.title });
    title.addEventListener("click", (e) => void this.openTask(task, import_obsidian7.Keymap.isModEvent(e)));
    const wos = this.plugin.workOs();
    if (wos && task.status !== "done" && task.status !== "cancelled") {
      const play = head.createEl("button", {
        cls: `th-btn th-icon-btn th-play${timing ? " is-on" : ""}`,
        attr: { "aria-label": timing ? `Stop the timer on ${task.title}` : `Start the timer on ${task.title}`, "data-fk": `play-${task.id}` }
      });
      (0, import_obsidian7.setIcon)(play, timing ? "square" : "play");
      play.addEventListener("click", () => void (timing ? wos.stop() : this.startTask(task)));
    }
    const meta = card.createDiv({ cls: "th-meta" });
    if (timing && cur) meta.createSpan({ cls: "th-chip th-chip-timing", text: `Timing \xB7 ${elapsed2(cur.start)}`, attr: { "data-th-since": String(cur.start) } });
    if (timing && cur?.intent) card.createEl("p", { cls: "th-card-intent", text: `\u{1F3AF} ${cur.intent}` });
    const pri = meta.createEl("button", {
      cls: `th-chip th-chip-pri th-pri-${task.priority}`,
      text: task.priority === "none" ? "Priority" : PRIORITIES[task.priority].label,
      attr: { "aria-label": `Priority: ${PRIORITIES[task.priority].label}. Change priority`, "data-fk": `pri-${task.id}` }
    });
    pri.addEventListener("click", () => {
      const i = PRIORITY_CYCLE.indexOf(task.priority);
      void this.plugin.writer.setPriority(task, PRIORITY_CYCLE[(i + 1) % PRIORITY_CYCLE.length] ?? "none");
    });
    if (task.due) {
      const overdue = task.due < today2 && task.status !== "done";
      const text = overdue ? `Overdue \xB7 ${formatDay2(task.due)}` : task.due === today2 ? "Due today" : `Due ${formatDay2(task.due)}`;
      meta.createSpan({ cls: `th-chip${overdue ? " th-chip-overdue" : ""}`, text });
    }
    if (task.estMinutes) meta.createSpan({ cls: "th-chip", text: `\u23F1 ${formatEst(task.estMinutes)}` });
    if (task.project && this.filters.project !== task.project) {
      const p = meta.createEl("button", { cls: "th-chip th-chip-project", text: task.project, attr: { "aria-label": `Show only project ${task.project}` } });
      p.addEventListener("click", () => this.showProject(task.project ?? ALL));
    }
    if (task.sourceName !== task.project && task.sourceName !== task.title) meta.createSpan({ cls: "th-source", text: task.sourceName });
    const foot = card.createDiv({ cls: "th-card-foot" });
    const statusLabel = foot.createEl("label", { cls: "th-field th-status" });
    statusLabel.createSpan({ text: "Status", cls: "th-sr-only" });
    const status = statusLabel.createEl("select", { attr: { "data-fk": `status-${task.id}` } });
    for (const s of STATUS_ORDER) status.createEl("option", { value: s, text: STATUSES[s].label });
    status.value = task.status;
    status.addEventListener("change", () => {
      const next = STATUS_ORDER.find((s) => s === status.value);
      if (next && next !== task.status) void this.changeStatus(task, next);
    });
    const prog = countSubtasks(task.subtasks);
    if (prog.total > 0) {
      const open = this.expanded.has(task.id);
      const toggle = foot.createEl("button", { cls: "th-sub-toggle", attr: { "aria-expanded": String(open), "data-fk": `subs-${task.id}` } });
      (0, import_obsidian7.setIcon)(toggle.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), open ? "chevron-down" : "chevron-right");
      toggle.createSpan({ text: `${prog.done}/${prog.total} subtasks${prog.doing > 0 ? ` \xB7 ${prog.doing} active` : ""}` });
      toggle.addEventListener("click", () => {
        if (this.expanded.has(task.id)) this.expanded.delete(task.id);
        else this.expanded.add(task.id);
        this.render();
      });
      const bar = card.createDiv({ cls: "th-progress", attr: { role: "progressbar", "aria-label": "Subtasks done", "aria-valuemin": "0", "aria-valuemax": String(prog.total), "aria-valuenow": String(prog.done) } });
      bar.createDiv({ cls: "th-progress-fill" }).style.width = `${Math.round(prog.done / prog.total * 100)}%`;
      if (open) this.renderSubtasks(card, task.path, task.subtasks);
    }
  }
  renderSubtasks(parent, path, nodes) {
    const ul = parent.createEl("ul", { cls: "th-subtasks" });
    for (const n of nodes) {
      const li = ul.createEl("li", { cls: `th-sub is-${n.status}` });
      const row = li.createEl("label", { cls: "th-sub-row" });
      const cb = row.createEl("input", { type: "checkbox", attr: { "data-fk": `sub-${path}::${n.line}` } });
      cb.checked = n.status === "done";
      row.createSpan({ cls: "th-sub-text", text: n.text });
      if (n.status === "now" || n.status === "doing" || n.status === "cancelled") row.createSpan({ cls: `th-tag th-tag-${n.status}`, text: STATUSES[n.status].label });
      cb.addEventListener("change", () => void this.plugin.writer.setSubtaskStatus(path, n.line, n.raw, cb.checked ? "done" : "open"));
      if (n.children.length > 0) this.renderSubtasks(li, path, n.children);
    }
  }
  // ---------- projects ----------
  renderProjects(root, projects, tasks) {
    const live = (p) => p.tasks.filter((t) => t.status !== "cancelled");
    const activeCount = (p) => p.tasks.filter((t) => t.status === "now" || t.status === "doing").length;
    const openCount = (p) => p.tasks.filter((t) => t.status === "open").length;
    const sorted = [...projects].sort((a, b) => activeCount(b) - activeCount(a) || openCount(b) - openCount(a) || a.name.localeCompare(b.name));
    const grid = root.createDiv({ cls: "th-projects" });
    for (const p of sorted) {
      const all = live(p);
      const done = all.filter((t) => t.status === "done").length;
      const card = grid.createEl("article", { cls: "th-project", attr: { "aria-labelledby": `th-p-${CSS.escape(p.name)}` } });
      card.createEl("h3", { text: p.name, attr: { id: `th-p-${CSS.escape(p.name)}` } });
      const counts = card.createEl("p", { cls: "th-project-counts" });
      counts.setText(
        all.length === 0 ? "No tasks yet" : `${openCount(p)} open \xB7 ${p.tasks.filter((t) => t.status === "now").length} do now \xB7 ${p.tasks.filter((t) => t.status === "doing").length} in progress \xB7 ${done} done`
      );
      if (all.length > 0) {
        const bar = card.createDiv({ cls: "th-progress", attr: { role: "progressbar", "aria-label": `${p.name} progress`, "aria-valuemin": "0", "aria-valuemax": String(all.length), "aria-valuenow": String(done) } });
        bar.createDiv({ cls: "th-progress-fill" }).style.width = `${Math.round(done / all.length * 100)}%`;
      }
      const next = p.tasks.filter((t) => t.status === "now" || t.status === "doing" || t.status === "open").sort(byPriorityThenDue2)[0];
      const nextEl = card.createEl("p", { cls: "th-project-next" });
      if (next) {
        nextEl.createSpan({ cls: "th-label", text: "Next: " });
        nextEl.createSpan({ text: next.title });
      } else {
        nextEl.addClass("th-warn");
        nextEl.setText("No next action. Add one, or archive this project.");
      }
      const actions = card.createDiv({ cls: "th-project-actions" });
      const tasksBtn = actions.createEl("button", { cls: "th-btn mod-cta", text: "Tasks and steps", attr: { "data-fk": `proj-tasks-${p.name}` } });
      tasksBtn.addEventListener("click", () => this.showTasks(p.name));
      const show = actions.createEl("button", { cls: "th-btn", text: "Show on board", attr: { "data-fk": `proj-show-${p.name}` } });
      show.addEventListener("click", () => this.showProject(p.name));
      const notePath = p.notePath;
      if (notePath) {
        const open = actions.createEl("button", { cls: "th-btn", text: "Open note", attr: { "data-fk": `proj-open-${p.name}` } });
        open.addEventListener("click", (e) => void this.openPath(notePath, -1, import_obsidian7.Keymap.isModEvent(e)));
      }
    }
    const unfiled = tasks.filter((t) => t.project === null && t.status !== "done" && t.status !== "cancelled").length;
    if (unfiled > 0) {
      const card = grid.createEl("article", { cls: "th-project th-project-unfiled" });
      card.createEl("h3", { text: "Not in a project" });
      card.createEl("p", { cls: "th-project-counts", text: `${unfiled} open tasks from journals and other notes` });
      const show = card.createEl("button", { cls: "th-btn", text: "Show on board" });
      show.addEventListener("click", () => this.showProject(NO_PROJECT));
    }
  }
  // ---------- navigation ----------
  async openTask(task, pane) {
    await this.openPath(task.path, task.kind === "inline" ? task.line : -1, pane);
  }
  async openPath(path, line, pane) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof import_obsidian7.TFile)) return;
    const leaf = this.app.workspace.getLeaf(pane === false ? "tab" : pane);
    await leaf.openFile(file, line >= 0 ? { eState: { line } } : {});
  }
};

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/writer.ts
var import_obsidian8 = require("obsidian");
var today = () => (0, import_obsidian8.moment)().format("YYYY-MM-DD");
function fileSlug(s) {
  return s.replace(/[\\/:*?"<>|#^[\]]/g, " ").trim().replace(/\s+-\s+/g, "_").replace(/\s*&\s*/g, "_and_").replace(/\s+/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
}
var parentFolder = (path) => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
var inFolder = (folder, name) => (0, import_obsidian8.normalizePath)(folder ? `${folder}/${name}` : name);
var TaskWriter = class {
  constructor(app, settings, workOs2) {
    this.app = app;
    this.settings = settings;
    this.workOs = workOs2;
  }
  async setStatus(task, status) {
    if (task.kind === "note") {
      const wos = this.workOs();
      if (status === "done" && wos && this.settings().noteVocab === "workos" && await wos.finish(task.path)) return "handed-off";
      const words = NOTE_WORDS[this.settings().noteVocab];
      const ok2 = await this.editFrontmatter(task.path, (fm) => {
        fm["status"] = words.status[status];
        if (status === "done") fm[words.doneKey] = today();
        else delete fm[words.doneKey];
      });
      return ok2 ? "applied" : "skipped";
    }
    const ok = await this.editLine(task.path, task.line, task.raw, (l) => applyStatus(l, status, today(), this.settings().fieldFormat));
    return ok ? "applied" : "skipped";
  }
  async setSubtaskStatus(path, line, raw, status) {
    await this.editLine(path, line, raw, (l) => applyStatus(l, status, today(), this.settings().fieldFormat));
  }
  async setPriority(task, priority) {
    if (task.kind === "note") {
      await this.editFrontmatter(task.path, (fm) => {
        if (priority === "none") delete fm["priority"];
        else fm["priority"] = priority;
      });
      return;
    }
    await this.editLine(task.path, task.line, task.raw, (l) => applyPriority(l, priority, this.settings().fieldFormat));
  }
  /** A task in a project (its home note's Tasks list, or a task note in its Tasks folder) or in the inbox. */
  async createTask(t) {
    const text = t.text.trim();
    if (!text) return;
    if (t.asNote) {
      await this.createTaskNote(text, t);
      return;
    }
    const s = this.settings();
    const home = t.project?.notePath ? this.app.vault.getAbstractFileByPath(t.project.notePath) : null;
    if (!(home instanceof import_obsidian8.TFile)) {
      const tag = t.project ? ` [project:: ${t.project.name}]` : "";
      await this.addTask(`${text}${tag}`, t.priority, t.due);
      return;
    }
    const line = applyDue(applyPriority(`- [ ] ${text}`, t.priority, s.fieldFormat), t.due, s.fieldFormat);
    await this.app.vault.process(home, (data) => insertUnderHeading(data, "## Tasks", line));
    new import_obsidian8.Notice(`Task added to ${home.basename}`);
  }
  async createTaskNote(text, t) {
    const wos = this.workOs();
    let path = null;
    if (wos?.createTask) {
      path = await wos.createTask(text, t.project?.name ?? null);
    } else {
      const s = this.settings();
      const name = fileSlug(text) || "Task";
      const folder = t.project?.notePath ? inFolder(parentFolder(t.project.notePath), "Tasks") : parentFolder((0, import_obsidian8.normalizePath)(s.inboxFile));
      path = inFolder(folder, `${name}.md`);
      if (!this.app.vault.getAbstractFileByPath(path)) {
        await this.ensureFolder(folder);
        const words = NOTE_WORDS[s.noteVocab];
        const project = t.project ? `"[[${t.project.name}]]"` : "";
        await this.app.vault.create(path, `---
type: task
status: ${words.status.open}
project: ${project}
created: ${today()}
---
# ${text}

## Steps
- [ ] 
`);
        const home = t.project?.notePath ? this.app.vault.getAbstractFileByPath(t.project.notePath) : null;
        if (home instanceof import_obsidian8.TFile) await this.app.vault.process(home, (data) => insertUnderHeading(data, "## Tasks", `- [ ] [[${name}]]`));
        else await this.addTask(`[[${name}]]`, "none", null, false);
      }
      new import_obsidian8.Notice(`Task note added: ${name}`);
    }
    if (!path || t.priority === "none" && !t.due) return;
    await this.editFrontmatter(path, (fm) => {
      if (t.priority !== "none") fm["priority"] = t.priority;
      if (t.due) fm["due"] = t.due;
    });
  }
  /** A step (subtask) under a task: nested under its line, or in a task note's Plan steps. */
  async addSubtask(task, text) {
    const clean = text.trim();
    if (!clean) return false;
    if (task.kind === "note") return this.processFile(task.path, (data) => withStep(data, clean));
    return this.addChild(task.path, task.line, task.raw, clean);
  }
  /** A step nested under any checkbox line (a task or one of its steps). */
  async addChild(path, line, raw, text) {
    const clean = text.trim();
    if (!clean) return false;
    return this.processFile(path, (data) => withChild(data, line, raw, clean), true);
  }
  /** Removes a checkbox line and every step nested under it. */
  async removeLine(path, line, raw) {
    return this.processFile(path, (data) => withoutBlock(data, line, raw), true);
  }
  /** A project: Work OS makes the full folder (home, Info, Learning, Explain, Tasks); without it, a folder and home note. */
  async createProject(raw) {
    const name = fileSlug(raw);
    if (!name) return null;
    const wos = this.workOs();
    if (wos?.createProject) return wos.createProject(raw);
    const s = this.settings();
    const folder = inFolder(s.projectsFolder, name);
    const path = inFolder(folder, `${name}.md`);
    if (!this.app.vault.getAbstractFileByPath(path)) {
      await this.ensureFolder(inFolder(folder, "Tasks"));
      await this.app.vault.create(path, `---
type: project
status: active
start: ${today()}
---
# ${raw.trim()}

## Why this exists
- 

## Tasks
`);
    }
    new import_obsidian8.Notice(`Project "${name}" created`);
    return name;
  }
  async ensureFolder(folder) {
    if (!folder || this.app.vault.getAbstractFileByPath(folder)) return;
    const parent = parentFolder(folder);
    if (parent) await this.ensureFolder(parent);
    await this.app.vault.createFolder(folder);
  }
  /** Edits a whole file; `fn` returns null when the line it needed has changed, and nothing is written. */
  async processFile(path, fn, lineCheck = false) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof import_obsidian8.TFile)) {
      new import_obsidian8.Notice("Task Hub: that note no longer exists.");
      return false;
    }
    let applied = false;
    await this.app.vault.process(file, (data) => {
      const next = fn(data);
      if (next === null) return data;
      applied = true;
      return next;
    });
    if (!applied && lineCheck) new import_obsidian8.Notice("Task Hub: that line changed since the board loaded. The board has refreshed. Try again.");
    return applied;
  }
  async addTask(text, priority, due = null, notify = true) {
    const s = this.settings();
    const path = (0, import_obsidian8.normalizePath)(s.inboxFile.endsWith(".md") ? s.inboxFile : `${s.inboxFile}.md`);
    const line = applyDue(applyPriority(`- [ ] ${text.trim()}`, priority, s.fieldFormat), due, s.fieldFormat);
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing instanceof import_obsidian8.TFile) {
      await this.app.vault.process(
        existing,
        (data) => s.inboxHeading ? insertUnderHeading(data, s.inboxHeading, line) : `${data.replace(/\s*$/, "")}
${line}
`
      );
    } else {
      const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      await this.ensureFolder(folder);
      await this.app.vault.create(path, s.inboxHeading ? `${s.inboxHeading}
${line}
` : `${line}
`);
    }
    if (notify) new import_obsidian8.Notice(`Task added to ${path}${s.inboxHeading ? ` (${s.inboxHeading.replace(/^#+\s*/, "")})` : ""}`);
  }
  async editFrontmatter(path, fn) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof import_obsidian8.TFile)) {
      new import_obsidian8.Notice("Task Hub: that note no longer exists.");
      return false;
    }
    await this.app.fileManager.processFrontMatter(file, (fm) => fn(fm));
    return true;
  }
  /** Rewrites one line, but only if it still matches what the board saw. Stops silent edits to the wrong line. */
  async editLine(path, line, expected, fn) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof import_obsidian8.TFile)) {
      new import_obsidian8.Notice("Task Hub: that note no longer exists.");
      return false;
    }
    let applied = false;
    await this.app.vault.process(file, (data) => {
      const lines = data.split("\n");
      const current = lines[line];
      if (current === void 0) return data;
      const cr = current.endsWith("\r");
      const body = cr ? current.slice(0, -1) : current;
      if (body !== expected || !TASK_LINE.test(body)) return data;
      lines[line] = `${fn(body)}${cr ? "\r" : ""}`;
      applied = true;
      return lines.join("\n");
    });
    if (!applied) new import_obsidian8.Notice("Task Hub: that line changed since the board loaded. The board has refreshed. Try again.");
    return applied;
  }
};

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/main.ts
var TaskHubPlugin = class extends import_obsidian9.Plugin {
  constructor() {
    super(...arguments);
    __publicField(this, "settings", { ...DEFAULT_SETTINGS });
    __publicField(this, "index");
    __publicField(this, "writer");
    __publicField(this, "resolvedOnce", false);
    __publicField(this, "rebuildSoon", (0, import_obsidian9.debounce)(() => void this.index.rebuild(), 600, true));
  }
  async onload() {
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
      })
    );
    this.registerEvent(this.app.vault.on("delete", (file) => this.index.remove(file.path)));
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        this.index.remove(oldPath);
        if (file instanceof import_obsidian9.TFile) void this.index.update(file);
      })
    );
    this.app.workspace.onLayoutReady(() => void this.index.rebuild());
  }
  /** Work OS Logger's timer, looked up each time so turning that plugin on or off needs no restart. */
  workOs() {
    return workOs(this.app);
  }
  async saveSettings() {
    await this.saveData(this.settings);
    this.rebuildSoon();
  }
  openQuickAdd() {
    new QuickAddModal(this.app, (text, priority) => this.writer.addTask(text, priority)).open();
  }
  openSettings() {
    const host = this.app;
    host.setting?.open();
    host.setting?.openTabById(this.manifest.id);
  }
  async activateView() {
    const { workspace } = this.app;
    const existing = workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? workspace.getLeaf("tab");
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await workspace.revealLeaf(leaf);
  }
};
