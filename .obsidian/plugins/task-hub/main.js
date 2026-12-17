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
var import_obsidian7 = require("obsidian");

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
function fmGet(fm, key) {
  return fm ? fm[key] : void 0;
}
function fmTags(fm) {
  return ((0, import_obsidian2.parseFrontMatterTags)(fm ?? null) ?? []).map((t) => t.replace(/^#/, "").toLowerCase());
}
function buildTree(items, lines) {
  const byLine = /* @__PURE__ */ new Map();
  for (const i of items) byLine.set(i.position.start.line, i);
  const nodes = /* @__PURE__ */ new Map();
  for (const i of items) {
    if (i.task === void 0) continue;
    const line = i.position.start.line;
    const raw = lines[line] ?? "";
    if (isBlankTask(raw)) continue;
    nodes.set(line, { line, raw, text: cleanTitle(raw), status: symbolToStatus(i.task), children: [] });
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
  /** `Projects/Foo/any/depth.md` → "Foo"; `Projects/Bar.md` → "Bar"; a `type: project` note → its name. */
  projectKeyFor(file) {
    const root = this.settings().projectsFolder;
    if (root && file.path.startsWith(`${root}/`)) {
      const parts = file.path.slice(root.length + 1).split("/");
      return parts.length > 1 ? parts[0] ?? null : file.basename;
    }
    return this.isProjectNote(this.app.metadataCache.getFileCache(file)?.frontmatter) ? file.basename : null;
  }
  linkDest(ref, source) {
    const target = ref.replace(/^\[\[|\]\]$/g, "").split("|")[0]?.split("#")[0]?.trim() ?? "";
    return target ? this.app.metadataCache.getFirstLinkpathDest(target, source) : null;
  }
  /** `project:: [[X]]`, `project: "[[X]]"`, `projects: [...]` (TaskNotes) or plain text. */
  projectRef(value, source) {
    const first = Array.isArray(value) ? value.find((v) => typeof v === "string") ?? null : value;
    if (typeof first !== "string" || first.trim() === "") return null;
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
    const headingAt = (line) => {
      let name = "";
      for (const h of headings) {
        if (h.position.start.line > line) break;
        name = h.heading;
      }
      return headingName(name).toLowerCase();
    };
    const roots = buildTree(items, lines).filter((n) => {
      if (!isNote && routine.has(headingAt(n.line))) return false;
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
        else if (c instanceof import_obsidian2.TFile && c.extension === "md") ensure(c.basename, c.path);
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
var import_obsidian5 = require("obsidian");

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

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/view.ts
var elapsed = (start) => formatEst(Math.max(0, Math.floor((Date.now() - start) / 6e4)));
var weekday = new Intl.DateTimeFormat(void 0, { weekday: "short" });
var dayName = (iso2) => weekday.format(/* @__PURE__ */ new Date(`${iso2}T00:00:00`));
var VIEW_TYPE = "task-hub-board";
var ALL = "__all";
var NO_PROJECT = "__none";
var PAGE = 40;
var EMPTY_HINT = {
  open: "Nothing open. Write - [ ] in any note and it shows up here.",
  now: "Nothing to do now. Drag up to a few tasks here, or set their status to Do now.",
  doing: "Nothing in progress.",
  done: "Nothing finished yet. Your first win lands here."
};
var dayFmt = new Intl.DateTimeFormat(void 0, { day: "numeric", month: "short" });
var formatDay = (iso2) => dayFmt.format(/* @__PURE__ */ new Date(`${iso2}T00:00:00`));
function byPriorityThenDue(a, b) {
  const p = PRIORITIES[b.priority].rank - PRIORITIES[a.priority].rank;
  if (p !== 0) return p;
  if (a.due !== b.due) return a.due === null ? 1 : b.due === null ? -1 : a.due.localeCompare(b.due);
  return b.mtime - a.mtime;
}
var TaskHubView = class extends import_obsidian5.ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    __publicField(this, "mode", "board");
    __publicField(this, "mobileCol", "now");
    __publicField(this, "filters", { query: "", project: ALL, priority: ALL });
    __publicField(this, "expanded", /* @__PURE__ */ new Set());
    __publicField(this, "limits", /* @__PURE__ */ new Map());
    __publicField(this, "unsubscribe", null);
    __publicField(this, "renderSoon", (0, import_obsidian5.debounce)(() => this.render(), 150, true));
    /** Tasks finished today at the last render; a rise means something was just finished (here or in a note). */
    __publicField(this, "prevToday", null);
    __publicField(this, "cheerText", "");
    __publicField(this, "justFinished", false);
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
      if (Number.isFinite(since)) el.setText(`Timing \xB7 ${elapsed(since)}`);
    });
  }
  async onClose() {
    this.unsubscribe?.();
    this.unsubscribe = null;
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
    if (keepFocus) {
      const el = root.querySelector(`[data-fk="${CSS.escape(keepFocus)}"]`);
      el?.focus();
      if (el instanceof HTMLInputElement && caret !== null) el.setSelectionRange(caret, caret);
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
    if (tasks.length === 0 && projects.length === 0) {
      const box = root.createDiv({ cls: "th-message" });
      box.createEl("h3", { text: "No tasks found" });
      box.createEl("p", { text: "Write - [ ] something in any note, or check which folders Task Hub is allowed to read." });
      const btn = box.createEl("button", { text: "Open Task Hub settings", cls: "mod-cta" });
      btn.addEventListener("click", () => this.plugin.openSettings());
      return;
    }
    switch (this.mode) {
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
    root.createEl("h2", { cls: "th-sr-only", text: this.mode === "board" ? "Task board" : "Projects" });
    const bar = root.createDiv({ cls: "th-toolbar" });
    const tabs = bar.createDiv({ cls: "th-tabs", attr: { role: "group", "aria-label": "View" } });
    for (const [mode, label, icon] of [["board", "Board", "kanban"], ["projects", "Projects", "folder-kanban"]]) {
      const b = tabs.createEl("button", { cls: "th-tab", attr: { "aria-pressed": String(this.mode === mode), "data-fk": `tab-${mode}` } });
      (0, import_obsidian5.setIcon)(b.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), icon);
      b.createSpan({ text: label });
      b.addEventListener("click", () => {
        this.mode = mode;
        this.render();
      });
    }
    if (this.mode === "board") {
      const search = bar.createEl("label", { cls: "th-field th-search" });
      search.createSpan({ text: "Search tasks", cls: "th-sr-only" });
      const input = search.createEl("input", { type: "search", attr: { placeholder: "Search\u2026", autocomplete: "off", "data-fk": "search" } });
      input.value = this.filters.query;
      input.addEventListener("input", () => {
        this.filters = { ...this.filters, query: input.value };
        this.renderSoon();
      });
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
    (0, import_obsidian5.setIcon)(add.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "plus");
    add.createSpan({ text: "Add task" });
    add.addEventListener("click", () => this.plugin.openQuickAdd());
    const rescan = actions.createEl("button", { cls: "th-btn th-icon-btn", attr: { "aria-label": "Rescan vault", "data-fk": "rescan" } });
    (0, import_obsidian5.setIcon)(rescan, "refresh-cw");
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
      next.createSpan({ cls: "th-chip th-chip-timing", text: `Timing \xB7 ${elapsed(cur.start)}`, attr: { "data-th-since": String(cur.start) } });
      if (cur.intent) next.createEl("p", { cls: "th-m-intent", text: `\u{1F3AF} Intention: ${cur.intent}` });
      const stop = next.createEl("button", { cls: "th-btn", attr: { "aria-label": "Stop the timer" } });
      (0, import_obsidian5.setIcon)(stop.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "square");
      stop.createSpan({ text: "Stop" });
      stop.addEventListener("click", () => void wos?.stop());
      return;
    }
    const t = upNext(tasks, (0, import_obsidian5.moment)().format("YYYY-MM-DD"));
    if (!t) {
      next.createSpan({ cls: "th-label", text: "All clear. Nothing open." });
      return;
    }
    next.createSpan({ cls: "th-label", text: "Up next" });
    const title = next.createEl("button", { cls: "th-title th-m-next-title", text: t.title, attr: { title: `Open ${t.sourceName}` } });
    title.addEventListener("click", (e) => void this.openTask(t, import_obsidian5.Keymap.isModEvent(e)));
    if (t.estMinutes) next.createSpan({ cls: "th-chip", text: `\u23F1 ${formatEst(t.estMinutes)}` });
    if (wos) {
      const go = next.createEl("button", { cls: "mod-cta th-btn", attr: { "aria-label": `Start the timer on ${t.title}` } });
      (0, import_obsidian5.setIcon)(go.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "play");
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
    const notice = new import_obsidian5.Notice(frag, 6e3);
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
    const cutoff = (0, import_obsidian5.moment)().subtract(s.doneDays, "days");
    const cutoffIso = cutoff.format("YYYY-MM-DD");
    const today2 = (0, import_obsidian5.moment)().format("YYYY-MM-DD");
    const byId = new Map(all.map((t) => [t.id, t]));
    const visible = all.filter((t) => this.matches(t));
    const columnItems = (col) => {
      const items = visible.filter((t) => t.status === col);
      if (col !== "done") return items.sort(byPriorityThenDue);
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
      const limit = this.limits.get(col) ?? PAGE;
      const cur = this.timing();
      for (const t of items.slice(0, limit)) this.renderCard(list, t, today2, cur);
      if (items.length > limit) {
        const more = section.createEl("button", { cls: "th-more", text: `Show ${Math.min(PAGE, items.length - limit)} more of ${items.length - limit}`, attr: { "data-fk": `more-${col}` } });
        more.addEventListener("click", () => {
          this.limits.set(col, limit + PAGE);
          this.render();
        });
      }
    }
  }
  renderCard(parent, task, today2, cur) {
    const timing = this.isTiming(task, cur);
    const card = parent.createEl("article", {
      cls: `th-card th-pri-${task.priority} is-${task.status}${timing ? " is-timing" : ""}`,
      attr: { draggable: String(!import_obsidian5.Platform.isMobile) }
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
    if (task.kind === "note") (0, import_obsidian5.setIcon)(title.createSpan({ cls: "th-icon th-note-icon", attr: { "aria-label": "Task note" } }), "file-text");
    title.createSpan({ text: task.title });
    title.addEventListener("click", (e) => void this.openTask(task, import_obsidian5.Keymap.isModEvent(e)));
    const wos = this.plugin.workOs();
    if (wos && task.status !== "done" && task.status !== "cancelled") {
      const play = head.createEl("button", {
        cls: `th-btn th-icon-btn th-play${timing ? " is-on" : ""}`,
        attr: { "aria-label": timing ? `Stop the timer on ${task.title}` : `Start the timer on ${task.title}`, "data-fk": `play-${task.id}` }
      });
      (0, import_obsidian5.setIcon)(play, timing ? "square" : "play");
      play.addEventListener("click", () => void (timing ? wos.stop() : this.startTask(task)));
    }
    const meta = card.createDiv({ cls: "th-meta" });
    if (timing && cur) meta.createSpan({ cls: "th-chip th-chip-timing", text: `Timing \xB7 ${elapsed(cur.start)}`, attr: { "data-th-since": String(cur.start) } });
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
      const text = overdue ? `Overdue \xB7 ${formatDay(task.due)}` : task.due === today2 ? "Due today" : `Due ${formatDay(task.due)}`;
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
      (0, import_obsidian5.setIcon)(toggle.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), open ? "chevron-down" : "chevron-right");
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
      const next = p.tasks.filter((t) => t.status === "now" || t.status === "doing" || t.status === "open").sort(byPriorityThenDue)[0];
      const nextEl = card.createEl("p", { cls: "th-project-next" });
      if (next) {
        nextEl.createSpan({ cls: "th-label", text: "Next: " });
        nextEl.createSpan({ text: next.title });
      } else {
        nextEl.addClass("th-warn");
        nextEl.setText("No next action. Add one, or archive this project.");
      }
      const actions = card.createDiv({ cls: "th-project-actions" });
      const show = actions.createEl("button", { cls: "th-btn", text: "Show on board", attr: { "data-fk": `proj-show-${p.name}` } });
      show.addEventListener("click", () => this.showProject(p.name));
      const notePath = p.notePath;
      if (notePath) {
        const open = actions.createEl("button", { cls: "th-btn", text: "Open note", attr: { "data-fk": `proj-open-${p.name}` } });
        open.addEventListener("click", (e) => void this.openPath(notePath, -1, import_obsidian5.Keymap.isModEvent(e)));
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
    if (!(file instanceof import_obsidian5.TFile)) return;
    const leaf = this.app.workspace.getLeaf(pane === false ? "tab" : pane);
    await leaf.openFile(file, line >= 0 ? { eState: { line } } : {});
  }
};

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/writer.ts
var import_obsidian6 = require("obsidian");
var today = () => (0, import_obsidian6.moment)().format("YYYY-MM-DD");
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
  async addTask(text, priority) {
    const s = this.settings();
    const path = (0, import_obsidian6.normalizePath)(s.inboxFile.endsWith(".md") ? s.inboxFile : `${s.inboxFile}.md`);
    const line = applyPriority(`- [ ] ${text.trim()}`, priority, s.fieldFormat);
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing instanceof import_obsidian6.TFile) {
      await this.app.vault.process(
        existing,
        (data) => s.inboxHeading ? insertUnderHeading(data, s.inboxHeading, line) : `${data.replace(/\s*$/, "")}
${line}
`
      );
    } else {
      const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      if (folder && !this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
      await this.app.vault.create(path, s.inboxHeading ? `${s.inboxHeading}
${line}
` : `${line}
`);
    }
    new import_obsidian6.Notice(`Task added to ${path}${s.inboxHeading ? ` (${s.inboxHeading.replace(/^#+\s*/, "")})` : ""}`);
  }
  async editFrontmatter(path, fn) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof import_obsidian6.TFile)) {
      new import_obsidian6.Notice("Task Hub: that note no longer exists.");
      return false;
    }
    await this.app.fileManager.processFrontMatter(file, (fm) => fn(fm));
    return true;
  }
  /** Rewrites one line, but only if it still matches what the board saw. Stops silent edits to the wrong line. */
  async editLine(path, line, expected, fn) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof import_obsidian6.TFile)) {
      new import_obsidian6.Notice("Task Hub: that note no longer exists.");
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
    if (!applied) new import_obsidian6.Notice("Task Hub: that line changed since the board loaded. The board has refreshed. Try again.");
    return applied;
  }
};

// ../../../../../../../../../../x05_Projects/06_Programming/WorkOS-Vault/.obsidian/plugins/task-hub/src/main.ts
var TaskHubPlugin = class extends import_obsidian7.Plugin {
  constructor() {
    super(...arguments);
    __publicField(this, "settings", { ...DEFAULT_SETTINGS });
    __publicField(this, "index");
    __publicField(this, "writer");
    __publicField(this, "resolvedOnce", false);
    __publicField(this, "rebuildSoon", (0, import_obsidian7.debounce)(() => void this.index.rebuild(), 600, true));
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
        if (file instanceof import_obsidian7.TFile) void this.index.update(file);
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
