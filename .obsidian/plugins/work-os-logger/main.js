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

// .obsidian/plugins/work-os-logger/src/main.ts
var main_exports = {};
__export(main_exports, {
  TIMER_EVENT: () => TIMER_EVENT,
  default: () => WorkOSLogger
});
module.exports = __toCommonJS(main_exports);
var import_obsidian2 = require("obsidian");

// .obsidian/plugins/work-os-logger/src/core.ts
var KINDS = [
  { id: "work", emoji: "\u{1F528}", label: "Doing the work" },
  { id: "learn", emoji: "\u{1F4DA}", label: "Learning / research" },
  { id: "talk", emoji: "\u{1F4AC}", label: "Messages and calls" },
  { id: "meeting", emoji: "\u{1F4C5}", label: "Meeting" },
  { id: "plan", emoji: "\u{1F9ED}", label: "Planning" },
  { id: "admin", emoji: "\u{1F4CB}", label: "Updates and admin" },
  { id: "interrupt", emoji: "\u26A1", label: "Interruption" }
];
var INTERRUPTIONS = "Interruptions";
function kindOf(id) {
  return KINDS.find((k) => k.id === id) ?? KINDS[0];
}
var NO_PROJECT = "No project";
var MEETINGS = "Meetings";
var plain = (p) => p === NO_PROJECT || p === MEETINGS;
var DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var LEVEL_MINS = 600;
function emptyDay() {
  return { total: 0, sessions: 0, meetingMins: 0, byProject: {}, byTask: {}, byKind: {}, done: [] };
}
function fmtDur(mins) {
  const m = Math.max(0, Math.round(mins));
  const h2 = Math.floor(m / 60);
  const r = m % 60;
  if (h2 === 0) return `${r}m`;
  return r === 0 ? `${h2}h` : `${h2}h ${String(r).padStart(2, "0")}m`;
}
function toUTC(date) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function addDays(date, n) {
  const dt = toUTC(date);
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}
function dow(date) {
  return toUTC(date).getUTCDay();
}
function weekStart(date) {
  const d = dow(date);
  return addDays(date, d === 0 ? -6 : 1 - d);
}
function isWeekend(date) {
  const d = dow(date);
  return d === 0 || d === 6;
}
function streak(days, today, skipWeekends) {
  let count = 0;
  let d = today;
  for (let i = 0; i < 3700; i++) {
    const logged = (days[d]?.total ?? 0) > 0;
    if (logged) count++;
    else if (d === today) {
    } else if (skipWeekends && isWeekend(d)) {
    } else break;
    d = addDays(d, -1);
  }
  return count;
}
function sumRange(days, start, nDays) {
  let t = 0;
  for (let i = 0; i < nDays; i++) t += days[addDays(start, i)]?.total ?? 0;
  return t;
}
function totalAll(days) {
  return Object.values(days).reduce((a, d) => a + (d.total ?? 0), 0);
}
function level(totalMins) {
  return {
    level: Math.floor(totalMins / LEVEL_MINS) + 1,
    into: totalMins % LEVEL_MINS,
    need: LEVEL_MINS
  };
}
var HEADING = /^#{1,6}\s/;
var DEFAULT_LOG_HEADING = "## Time Log";
function asHeading(s, fallback) {
  const t = s.trim().replace(/\s+/g, " ");
  if (!t) return fallback;
  return /^#{1,6} \S/.test(t) ? t : `## ${t.replace(/^#+\s*/, "")}`;
}
function sectionLines(content, headings) {
  const want = new Set(headings.map((x) => x.trim()));
  const out = [];
  let inside = false;
  for (const l of content.split("\n")) {
    if (HEADING.test(l)) {
      inside = want.has(l.trim());
      continue;
    }
    if (inside) out.push(l);
  }
  return out;
}
function insertUnderHeading(content, heading, line, atTop = false) {
  const h2 = heading.trim();
  const lines = content.split("\n");
  const i = lines.findIndex((l) => l.trim() === h2);
  if (i === -1) {
    const base = content.replace(/\s+$/, "");
    return (base ? base + "\n\n" : "") + h2 + "\n" + line + "\n";
  }
  if (atTop) {
    if (lines[i + 1] !== void 0 && /^-\s*$/.test(lines[i + 1].trim())) lines.splice(i + 1, 1);
    lines.splice(i + 1, 0, line);
    return lines.join("\n");
  }
  let end = lines.length;
  for (let j = i + 1; j < lines.length; j++) {
    if (HEADING.test(lines[j])) {
      end = j;
      break;
    }
  }
  let k = end - 1;
  while (k > i && lines[k].trim() === "") k--;
  if (k > i && /^-\s*$/.test(lines[k].trim())) {
    lines.splice(k, 1);
    k--;
    while (k > i && lines[k].trim() === "") k--;
  }
  lines.splice(k + 1, 0, line);
  const next = lines[k + 2];
  if (next !== void 0 && HEADING.test(next)) lines.splice(k + 2, 0, "");
  return lines.join("\n");
}
var RUN_MARK = "%%wos-run%%";
function upsertRunningLine(content, heading, line, atTop = false) {
  const lines = content.split("\n");
  const i = lines.findIndex((l) => l.includes(RUN_MARK));
  if (i === -1) return insertUnderHeading(content, heading, line, atTop);
  const cr = lines[i].endsWith("\r") ? "\r" : "";
  if (lines[i] === line + cr) return content;
  lines[i] = line + cr;
  return lines.join("\n");
}
function removeRunningLines(content) {
  if (!content.includes(RUN_MARK)) return content;
  return content.split("\n").filter((l) => !l.includes(RUN_MARK)).join("\n");
}
function replaceAutoBlock(content, key, body) {
  const s = `%% ${key}:start %%`;
  const e = `%% ${key}:end %%`;
  const a = content.indexOf(s);
  const b = content.indexOf(e);
  const block = `${s}
${body.trim()}
${e}`;
  if (a !== -1 && b !== -1 && b > a) return content.slice(0, a) + block + content.slice(b + e.length);
  return content.replace(/\s+$/, "") + "\n\n" + block + "\n";
}
function safeName(s) {
  return s.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim();
}
function fileSlug(s) {
  return safeName(s).replace(/\s+-\s+/g, "_").replace(/\s*&\s*/g, "_and_").replace(/\s+/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
}
function mergeWeek(days, ws) {
  const out = {
    total: 0,
    sessions: 0,
    meetingMins: 0,
    byProject: {},
    byTask: {},
    byKind: {},
    done: [],
    perDay: []
  };
  for (let i = 0; i < 7; i++) {
    const date = addDays(ws, i);
    const d = days[date];
    out.perDay.push({ date, total: d?.total ?? 0 });
    if (!d) continue;
    out.total += d.total;
    out.sessions += d.sessions;
    out.meetingMins += d.meetingMins ?? 0;
    for (const [p, m] of Object.entries(d.byProject)) out.byProject[p] = (out.byProject[p] ?? 0) + m;
    for (const [k, m] of Object.entries(d.byKind ?? {})) out.byKind[k] = (out.byKind[k] ?? 0) + m;
    for (const [t, s] of Object.entries(d.byTask)) {
      const cur = out.byTask[t] ?? { mins: 0, project: s.project };
      cur.mins += s.mins;
      out.byTask[t] = cur;
    }
    for (const t of d.done ?? []) if (!out.done.includes(t)) out.done.push(t);
  }
  return out;
}
function sortedEntries(rec, val) {
  return Object.entries(rec).sort((a, b) => val(b[1]) - val(a[1]));
}
function buildWeekBlock(days, ws) {
  const w = mergeWeek(days, ws);
  const out = [];
  out.push(`**Total logged:** ${fmtDur(w.total)} in ${w.sessions} sessions \xB7 meetings ${fmtDur(w.meetingMins)} \xB7 tasks finished ${w.done.length}`, "");
  out.push("| Day | Time |", "|---|---|");
  for (const d of w.perDay) out.push(`| ${DAY_NAMES[dow(d.date)]} ${d.date} | ${d.total ? fmtDur(d.total) : "\u2013"} |`);
  out.push("", "| Project | Time |", "|---|---|");
  for (const [p, m] of sortedEntries(w.byProject, (v) => v)) out.push(`| ${plain(p) ? p : `[[${p}]]`} | ${fmtDur(m)} |`);
  out.push("", "| Worked on | Project | Time | Finished |", "|---|---|---|---|");
  for (const [t, s] of sortedEntries(w.byTask, (v) => v.mins)) {
    out.push(`| [[${t}]] | ${s.project} | ${fmtDur(s.mins)} | ${w.done.includes(t) ? "\u2705" : ""} |`);
  }
  return out.join("\n");
}
function buildStatus(days, today) {
  const t = days[today] ?? emptyDay();
  const out = [`**Worked on (${fmtDur(t.total)}):**`];
  const tasks = sortedEntries(t.byTask, (v) => v.mins);
  if (tasks.length === 0) out.push("- nothing logged yet");
  for (const [name, s] of tasks) {
    const proj = s.project && !plain(s.project) && s.project !== name ? ` (${s.project})` : "";
    out.push(`- ${name}${proj} \u2014 ${fmtDur(s.mins)}${t.done.includes(name) ? " \u2705 done" : ""}`);
  }
  return out.join("\n");
}
var p2 = (n) => String(n).padStart(2, "0");
function ymd(d) {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}
function hhmm(d) {
  return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
function isoWeekLabel(date) {
  const thu = toUTC(addDays(date, 4 - (dow(date) || 7)));
  const jan1 = Date.UTC(thu.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((thu.getTime() - jan1) / 864e5 + 1) / 7);
  return `${thu.getUTCFullYear()}-W${p2(week)}`;
}
function inboxItems(content) {
  const lines = content.split("\n");
  const start = lines.findIndex((l) => l.trim() === "## Items");
  let end = lines.length;
  if (start !== -1) {
    for (let j = start + 1; j < lines.length; j++) {
      if (HEADING.test(lines[j])) {
        end = j;
        break;
      }
    }
  }
  const items = [];
  for (let i = start + 1; i < end; i++) {
    const m = /^\s*[-*]\s+(?:\[[ xX]\]\s+)?(\S.*)$/.exec(lines[i]);
    if (m) items.push({ text: m[1].trim(), raw: lines[i] });
  }
  return items;
}
function removeExactLine(content, line, fromEnd = false) {
  const lines = content.split("\n");
  const i = fromEnd ? lines.lastIndexOf(line) : lines.indexOf(line);
  if (i === -1) return content;
  lines.splice(i, 1);
  return lines.join("\n");
}
function stripStamp(text) {
  return text.replace(/\s*\(\d\d-\d\d \d\d:\d\d\)\s*$/, "").trim();
}
function parseDaily(content, projects, headings = [DEFAULT_LOG_HEADING]) {
  var _a;
  const day = emptyDay();
  for (const line of sectionLines(content, headings)) {
    const m = /^\s*- \d\d:\d\d-\d\d:\d\d \[mins:: (\d+)\]\s*(.*)$/.exec(line);
    if (!m) continue;
    const mins = parseInt(m[1], 10);
    let rest = m[2].trim();
    let kind = "work";
    for (const k of KINDS) {
      if (rest.startsWith(k.emoji)) {
        kind = k.id;
        rest = rest.slice(k.emoji.length).trim();
        break;
      }
    }
    const head = rest.split(" \u2014 ")[0];
    const links = Array.from(head.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)).map((x) => x[1]);
    const title = links[0] ?? (head.trim() || "General work");
    const pKey = links[1] ?? (kind === "meeting" ? MEETINGS : kind === "interrupt" ? INTERRUPTIONS : projects.has(title) ? title : NO_PROJECT);
    day.total += mins;
    day.sessions += 1;
    if (kind === "meeting") day.meetingMins += mins;
    day.byKind[kind] = (day.byKind[kind] ?? 0) + mins;
    day.byProject[pKey] = (day.byProject[pKey] ?? 0) + mins;
    const t = (_a = day.byTask)[title] ?? (_a[title] = { mins: 0, project: pKey });
    t.mins += mins;
  }
  return day;
}
function gapOk(a, b, skipWeekends) {
  for (let d = addDays(a, 1); d < b; d = addDays(d, 1)) if (!(skipWeekends && isWeekend(d))) return false;
  return true;
}
function bestStreak(days, skipWeekends) {
  const dates = Object.keys(days).filter((d) => days[d].total > 0).sort();
  let best = 0;
  let run = 0;
  let prev = "";
  for (const d of dates) {
    run = prev && gapOk(prev, d, skipWeekends) ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}
function scoreData(days, today, goalMins, skipWeekends, inbox) {
  const t = days[today] ?? emptyDay();
  const ws = weekStart(today);
  const week = mergeWeek(days, ws);
  const lv = level(totalAll(days));
  const st = streak(days, today, skipWeekends);
  return {
    today: t.total,
    sessions: t.sessions,
    yesterday: days[addDays(today, -1)]?.total ?? 0,
    goal: goalMins,
    streak: st,
    best: Math.max(st, bestStreak(days, skipWeekends)),
    week: week.total,
    lastWeek: sumRange(days, addDays(ws, -7), 7),
    weekDone: week.done.length,
    level: lv.level,
    levelInto: lv.into,
    levelNeed: lv.need,
    inbox,
    last7: Array.from({ length: 7 }, (_, i) => {
      const d = addDays(today, i - 6);
      return { label: DAY_NAMES[dow(d)], mins: days[d]?.total ?? 0, isToday: d === today };
    }),
    projects: sortedEntries(week.byProject, (v) => v),
    kinds: sortedEntries(week.byKind, (v) => v).map(([k, m]) => [`${kindOf(k).emoji} ${kindOf(k).label}`, m]),
    doneToday: t.done
  };
}
function buildNow(t, paused = null, pin = null) {
  const foot = "\n\n> Written by Work OS so the running timer follows you between laptop and phone. Do not edit by hand.\n";
  const pausedFm = [
    ...paused ? [`timer_paused: ${JSON.stringify(JSON.stringify(paused))}`] : [],
    ...pin ? [`timer_pin: ${JSON.stringify(JSON.stringify(pin))}`] : []
  ];
  const pausedLine = (paused ? `

\u23F8 Paused: [[${paused.title}]] since ${hhmm(new Date(paused.start))}. Menu \u2192 C continues it.` : "") + (pin ? `

\u{1F4CC} Pinned: [[${pin.title}]]. Start, jot and "log time I forgot" go here until you clear it (Menu \u2192 G).` : "");
  if (!t) return ["---", "type: timer", ...pausedFm, "---"].join("\n") + `
# Now

Nothing is being timed.${pausedLine}${foot}`;
  const k = kindOf(t.activity ?? (t.kind === "meeting" ? "meeting" : "work"));
  const fm = [
    "---",
    "type: timer",
    `timer_path: ${JSON.stringify(t.path)}`,
    `timer_title: ${JSON.stringify(t.title)}`,
    `timer_start: ${t.start}`,
    `timer_kind: ${t.kind}`,
    `timer_activity: ${k.id}`,
    `timer_label: ${JSON.stringify(t.label ?? "")}`
  ];
  if (t.back) fm.push(`timer_back: ${JSON.stringify(JSON.stringify(t.back))}`);
  if (t.target) fm.push(`timer_target: ${t.target}`);
  if (t.intent) fm.push(`timer_intent: ${JSON.stringify(t.intent)}`);
  fm.push(...pausedFm);
  fm.push("---", "# Now", "", `\u25B6 ${k.emoji} ${t.label ? `${t.label} \xB7 ` : ""}[[${t.title}]] since ${hhmm(new Date(t.start))} (${ymd(new Date(t.start))}).`);
  if (t.intent) fm.push("", `\u{1F3AF} Intention: ${t.intent}`);
  if (t.back) fm.push("", `Paused for this: [[${t.back.title}]]. Stopping this timer offers to go back to it.`);
  return fm.join("\n") + pausedLine + foot;
}
function parsePaused(content) {
  const fm = /^---\n([\s\S]*?)\n---/.exec(content);
  const m = fm ? /^timer_paused: (.*)$/m.exec(fm[1]) : null;
  if (!m) return null;
  try {
    const t = JSON.parse(String(JSON.parse(m[1].trim())));
    if (typeof t.path !== "string" || typeof t.title !== "string" || typeof t.start !== "number") return null;
    return {
      path: t.path,
      title: t.title,
      start: t.start,
      kind: t.kind === "meeting" ? "meeting" : "work",
      activity: typeof t.activity === "string" ? t.activity : void 0,
      label: typeof t.label === "string" ? t.label : "",
      back: t.back ?? null,
      target: typeof t.target === "number" ? t.target : 0,
      intent: typeof t.intent === "string" ? t.intent : ""
    };
  } catch {
    return null;
  }
}
function parseNow(content) {
  const fm = /^---\n([\s\S]*?)\n---/.exec(content);
  if (!fm) return null;
  const get = (k) => {
    const m = new RegExp(`^${k}: (.*)$`, "m").exec(fm[1]);
    return m ? m[1].trim() : null;
  };
  const start = Number(get("timer_start"));
  const rawPath = get("timer_path");
  if (!rawPath || !start) return null;
  try {
    const path = String(JSON.parse(rawPath));
    const rawTitle = get("timer_title");
    const title = rawTitle ? String(JSON.parse(rawTitle)) : path;
    const kind = get("timer_kind") === "meeting" ? "meeting" : "work";
    const activity = get("timer_activity") ?? (kind === "meeting" ? "meeting" : "work");
    const rawLabel = get("timer_label");
    const label = rawLabel ? String(JSON.parse(rawLabel)) : "";
    const rawBack = get("timer_back");
    const back = rawBack ? JSON.parse(String(JSON.parse(rawBack))) : null;
    const target = Number(get("timer_target")) || 0;
    const rawIntent = get("timer_intent");
    const intent = rawIntent ? String(JSON.parse(rawIntent)) : "";
    return { path, title, start, kind, activity, label, back, target, intent };
  } catch {
    return null;
  }
}
function parsePin(content) {
  const fm = /^---\n([\s\S]*?)\n---/.exec(content);
  const m = fm ? /^timer_pin: (.*)$/m.exec(fm[1]) : null;
  if (!m) return null;
  try {
    const p = JSON.parse(String(JSON.parse(m[1].trim())));
    return typeof p.path === "string" && typeof p.title === "string" ? { path: p.path, title: p.title } : null;
  } catch {
    return null;
  }
}
var PRIORITIES = [
  { id: "high", emoji: "\u{1F534}", label: "High", mark: "\u23EB" },
  { id: "medium", emoji: "\u{1F7E1}", label: "Medium", mark: "\u{1F53C}" },
  { id: "low", emoji: "\u{1F7E2}", label: "Low", mark: "\u{1F53D}" }
];
function parsePriority(v) {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return PRIORITIES.find((p) => p.id === s)?.id ?? null;
}
function priorityOfText(s) {
  if (/⏫|🔺/.test(s)) return "high";
  if (/🔼/.test(s)) return "medium";
  if (/🔽/.test(s)) return "low";
  return null;
}
function priorityRank(p) {
  const i = PRIORITIES.findIndex((x) => x.id === p);
  return i === -1 ? PRIORITIES.length : i;
}
function stripTaskMarks(s) {
  return s.replace(/📅\s*\d{4}-\d\d-\d\d/g, "").replace(/⏫|🔺|🔼|🔽/g, "").replace(/\s+/g, " ").trim();
}
function matchesDate(due, f, today) {
  switch (f.mode) {
    case "all":
      return true;
    case "soon":
      return due !== null && due <= today;
    case "week":
      return due !== null && due <= addDays(weekStart(today), 6);
    case "on":
      return due === f.date;
  }
}
function parseDateInput(s, today) {
  const v = s.trim().toLowerCase();
  if (/^\d{4}-\d\d-\d\d$/.test(v)) return v;
  if (v === "today") return today;
  if (v === "tomorrow") return addDays(today, 1);
  const m = /^\+(\d{1,3})$/.exec(v);
  return m ? addDays(today, parseInt(m[1], 10)) : null;
}
function nextWeekday(today, day) {
  return addDays(today, (day - dow(today) + 7) % 7);
}
var OUTCOMES = [
  { mark: "\u2705", label: "\u2705 I did what I said" },
  { mark: "\u{1F7E1}", label: "\u{1F7E1} Partly" },
  { mark: "\u{1F635}", label: "\u{1F635} I got distracted" }
];
function countOutcomes(dailyContent, headings = [DEFAULT_LOG_HEADING]) {
  const out = {};
  for (const line of sectionLines(dailyContent, headings)) {
    if (!/\[mins:: \d+\]/.test(line)) continue;
    for (const o of OUTCOMES) if (line.trimEnd().endsWith(o.mark)) out[o.mark] = (out[o.mark] ?? 0) + 1;
  }
  return out;
}
function sumTimeLog(content, headings = [DEFAULT_LOG_HEADING]) {
  let total = 0;
  for (const line of sectionLines(content, headings)) {
    const m = /^\s*- .*\[mins:: (\d+)\]/.exec(line);
    if (m) total += parseInt(m[1], 10);
  }
  return total;
}
function parseCheckboxes(content) {
  const out = [];
  let heading = "";
  let inCode = false;
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const h2 = /^#{1,6}\s+(.*)$/.exec(l);
    if (h2) {
      heading = h2[1].trim();
      continue;
    }
    const m = /^(\s*)(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(\S.*)$/.exec(l);
    if (m) out.push({ line: i, text: m[3].trim(), done: m[2] !== " ", heading, indent: m[1].length });
  }
  return out;
}
function setCheckbox(content, line, text, done) {
  const lines = content.split("\n");
  const l = lines[line];
  if (l === void 0) return null;
  const m = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+)(\S.*)$/.exec(l);
  if (!m || m[4].trim() !== text) return null;
  lines[line] = `${m[1]}${done ? "x" : " "}${m[3]}${m[4]}`;
  return lines.join("\n");
}
function plainText(s) {
  return s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").replace(/\[\[([^\]]+)\]\]/g, "$1").replace(/\*\*|__/g, "");
}
function dueOf(s) {
  const m = /📅\s*(\d{4}-\d\d-\d\d)/.exec(s);
  return m ? m[1] : null;
}
function leadingTime(text, now) {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*[-–·:]?\s+(.+)$/i.exec(text.trim());
  if (!m || m[2] === void 0 && !m[3]) return { time: null, rest: text.trim() };
  let h2 = Number(m[1]);
  const min = Number(m[2] ?? "0");
  const ampm = m[3]?.toLowerCase();
  if (h2 > 23 || min > 59 || ampm && (h2 < 1 || h2 > 12)) return { time: null, rest: text.trim() };
  if (ampm === "pm" && h2 < 12) h2 += 12;
  else if (ampm === "am" && h2 === 12) h2 = 0;
  else if (!ampm && h2 >= 1 && h2 <= 11 && h2 + 12 <= now.getHours()) h2 += 12;
  return { time: `${String(h2).padStart(2, "0")}:${String(min).padStart(2, "0")}`, rest: m[4].trim() };
}

// .obsidian/plugins/work-os-logger/src/focus.ts
var import_obsidian = require("obsidian");
var CHECK_IN_CHOICES = [0, 10, 15, 20, 25, 30, 45, 60];
var PRAISE = [
  "Focus held.",
  "Still on it. Nice.",
  "Locked in.",
  "That's deep work.",
  "Steady. Keep going.",
  "Your future self thanks you."
];
var pick = (xs) => xs[Math.floor(Math.random() * xs.length)];
function tallyFocus(prev, today, answer) {
  const base = prev && prev.date === today ? { ...prev } : { date: today, held: 0, drifted: 0, run: prev?.run ?? 0, best: prev?.best ?? 0 };
  if (answer === "held") {
    base.held += 1;
    base.run += 1;
    base.best = Math.max(base.best, base.run);
  } else if (answer === "drifted" || answer === "park") {
    base.drifted += 1;
    base.run = 0;
  }
  return base;
}
function focusMessage(t, answer, what) {
  const today = `Today: \u{1F3AF} ${t.held} focused \xB7 \u{1F635} ${t.drifted} drifted`;
  if (answer === "held") {
    const streak2 = t.run > 1 ? ` ${t.run} in a row${t.run === t.best ? " \xB7 your best yet! \u{1F3C6}" : ` (best ${t.best})`}` : "";
    return `\u{1F3AF} ${pick(PRAISE)}${streak2}
${today}`;
  }
  if (answer === "skip") return `\u23ED Check-in skipped. Still timing: ${what}`;
  return `\u{1F635} Noticing is the skill, and you just did it.
Back to: ${what}
${today}`;
}
function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1e3));
  const h2 = Math.floor(s / 3600);
  const m = Math.floor(s % 3600 / 60);
  const sec = s % 60;
  const two = (n) => String(n).padStart(2, "0");
  return h2 > 0 ? `${h2}:${two(m)}:${two(sec)}` : `${two(m)}:${two(sec)}`;
}
var IntentionModal = class extends import_obsidian.Modal {
  constructor(app, task, onDone) {
    super(app);
    this.task = task;
    this.onDone = onDone;
    __publicField(this, "sent", false);
  }
  onOpen() {
    this.modalEl.addClass("wos-intent");
    this.titleEl.setText("Set your intention");
    const form = this.contentEl.createEl("form", { cls: "wos-intent-form" });
    const label = form.createEl("label", { cls: "wos-intent-label", attr: { for: "wos-intent-input" } });
    label.createSpan({ text: "What will be true when you stop working on " });
    label.createEl("strong", { text: this.task });
    label.createSpan({ text: "?" });
    const input = form.createEl("input", {
      type: "text",
      attr: { id: "wos-intent-input", name: "intention", autocomplete: "off", placeholder: "e.g. First draft of the intro sent for review\u2026", "aria-describedby": "wos-intent-hint", enterkeyhint: "done" }
    });
    form.createEl("p", { cls: "wos-intent-hint", text: "Optional. One small, finishable outcome works best.", attr: { id: "wos-intent-hint" } });
    const row = form.createDiv({ cls: "wos-focus-actions" });
    row.createEl("button", { type: "submit", text: "Set intention", cls: "mod-cta" });
    const skip = row.createEl("button", { type: "button", text: "Skip" });
    skip.addEventListener("click", () => this.send(""));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      this.send(input.value.replace(/\s+/g, " ").trim());
    });
    window.setTimeout(() => input.focus(), 0);
  }
  send(intent) {
    this.sent = true;
    this.close();
    this.onDone(intent);
  }
  onClose() {
    this.contentEl.empty();
    if (!this.sent) this.onDone("");
  }
};
var FocusCheckModal = class extends import_obsidian.Modal {
  constructor(app, what, mins, onAnswer, intent = "") {
    super(app);
    this.what = what;
    this.mins = mins;
    this.onAnswer = onAnswer;
    this.intent = intent;
    __publicField(this, "answered", false);
  }
  onOpen() {
    this.modalEl.addClass("wos-focus-check");
    this.titleEl.setText("Focus check-in");
    const { contentEl } = this;
    contentEl.createEl("p", { cls: "wos-focus-q", text: "Are you still on:" });
    contentEl.createEl("p", { cls: "wos-focus-what", text: this.what });
    if (this.intent) contentEl.createEl("p", { cls: "wos-focus-intent", text: `\u{1F3AF} Intention: ${this.intent}` });
    contentEl.createEl("p", { cls: "wos-focus-sub", text: `${this.mins} min since the timer started. Be honest: it only counts for you.` });
    const row = contentEl.createDiv({ cls: "wos-focus-actions" });
    const btn = (text, answer, cta = false) => {
      const b = row.createEl("button", { text, cls: cta ? "mod-cta" : "" });
      b.addEventListener("click", () => this.answer(answer));
      return b;
    };
    const yes = btn("\u{1F3AF} Yes, focused", "held", true);
    btn("\u{1F635} I drifted", "drifted");
    btn("\u{1F4E5} Drifted: park the thought", "park");
    btn("Skip", "skip");
    window.setTimeout(() => yes.focus(), 0);
  }
  answer(a) {
    this.answered = true;
    this.close();
    this.onAnswer(a);
  }
  onClose() {
    this.contentEl.empty();
    if (!this.answered) this.onAnswer("skip");
  }
};

// .plugin-source/shared/bloom.ts
var PETALS = 10;
var OPEN = "cubic-bezier(0.34, 1.56, 0.64, 1)";
var SETTLE = "cubic-bezier(0.16, 1, 0.3, 1)";
var TINTS = ["rose", "soft", "rose", "gold", "soft", "leaf"];
function petalsFor(share) {
  if (share >= 1) return PETALS;
  return share <= 0 ? 0 : Math.min(PETALS - 1, Math.max(1, Math.round(share * PETALS)));
}
var isStill = (win) => win.matchMedia("(prefers-reduced-motion: reduce)").matches;
var between = (a, b) => a + Math.random() * (b - a);
function flower(parent, count, had, open, still) {
  const svg = parent.createSvg("svg", { cls: "vk-flower", attr: { viewBox: "0 0 100 100" } });
  const w = count > 6 ? 17 : 27;
  const shape = `M50 50C${50 - w} 40 ${52 - w} 16 50 4C${48 + w} 16 ${50 + w} 40 50 50Z`;
  for (let i = open; i < count; i++) svg.createSvg("path", { cls: "vk-petal-shut", attr: { d: shape, transform: `rotate(${i * 360 / count} 50 50)` } });
  for (let i = 0; i < open; i++) {
    const petal = svg.createSvg("g", { attr: { transform: `rotate(${i * 360 / count} 50 50)` } }).createSvg("g", { cls: "vk-petal" });
    petal.createSvg("path", { attr: { d: shape } });
    petal.createSvg("path", { cls: "is-light", attr: { d: "M50 46C44 36 45 22 50 13C55 22 56 36 50 46Z" } });
    if (still || i < had) continue;
    petal.animate([{ transform: "scale(0)" }, { transform: "scale(1)" }], { duration: 520, delay: 160 + (i - had) * 60, easing: OPEN, fill: "backwards" });
  }
  const middle = svg.createSvg("g", { cls: "vk-flower-middle" });
  middle.createSvg("circle", { attr: { cx: 50, cy: 50, r: count > 6 ? 17 : 14 } });
  const tick = middle.createSvg("path", { attr: { d: "M42 51l6 6 11-13" } });
  if (still) return;
  middle.animate([{ transform: "scale(0.3)" }, { transform: "scale(1)" }], { duration: 420, easing: OPEN });
  tick.animate([{ strokeDashoffset: 28 }, { strokeDashoffset: 0 }], { duration: 320, delay: 200, easing: "ease-out", fill: "backwards" });
}
function drift(layer, i, path, duration, delay) {
  const p = layer.createSpan({ cls: `vk-drift is-${TINTS[i % TINTS.length] ?? "rose"}` });
  const size = between(0.75, 1.3);
  const turn = between(0, 360);
  const side = Math.random() < 0.5 ? -1 : 1;
  p.animate(path.map(([x, y], n) => ({
    transform: `translate(${Math.round(x)}px, ${Math.round(y)}px) rotate(${Math.round(turn + side * n * 55)}deg) rotateX(${n * 70}deg) scale(${n === 0 ? 0.3 : size})`,
    opacity: n === path.length - 1 ? 0 : 1,
    easing: n === 0 ? SETTLE : "ease-in-out"
  })), { duration, delay, fill: "both" });
}
function lift(layer, x, y, count, reach) {
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI * ((i + Math.random()) / count);
    const far = reach * between(0.45, 1);
    const [px, py] = [x + Math.cos(angle) * far, y + Math.sin(angle) * far * 0.8];
    const sway = between(10, 26) * (i % 2 === 0 ? 1 : -1);
    const fall = reach * between(0.35, 0.6);
    drift(layer, i, [[x, y], [px, py], [px + sway, py + fall], [px - sway, py + fall * 2], [px + sway * 0.5, py + fall * 3]], between(2e3, 2800), between(0, 120));
  }
}
function shower(layer, wide, high) {
  const count = Math.round(Math.min(44, Math.max(20, wide / 26)));
  for (let i = 0; i < count; i++) {
    const x = (i + Math.random()) / count * wide;
    const sway = between(20, 60) * (i % 2 === 0 ? 1 : -1);
    const end = high * between(0.6, 1);
    drift(layer, i, [0, 1, 2, 3, 4].map((n) => [x + (n % 2 === 0 ? 0 : sway), -30 + end * n / 4]), between(2800, 4e3), between(0, 700));
  }
}
function air(doc, forMs) {
  const layer = doc.body.createDiv({ cls: "vk-air", attr: { "aria-hidden": "true" } });
  doc.defaultView?.setTimeout(() => layer.remove(), forMs);
  return layer;
}
function blossom(doc, at) {
  const win = doc.defaultView;
  if (!win) return;
  win.navigator.vibrate?.(15);
  const still = isStill(win);
  const layer = air(doc, still ? 900 : 2900);
  const [x, y] = [at.left + at.width / 2, at.top + at.height / 2];
  const el = layer.createDiv({ cls: "vk-blossom" });
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  flower(el, 6, 0, 6, still);
  if (still) return;
  el.animate([{ transform: "translate(-50%, -50%) rotate(-40deg)", opacity: 1, easing: SETTLE }, { transform: "translate(-50%, -50%) rotate(0)", opacity: 1, offset: 0.72, easing: "ease-in" }, { transform: "translate(-50%, -80%) scale(0.8)", opacity: 0 }], { duration: 1500, fill: "forwards" });
  lift(layer, x, y, 6, 60);
}
var current = null;
function cheer(doc, at, c) {
  const win = doc.defaultView;
  if (!win) return;
  current?.remove();
  const still = isStill(win);
  const card = doc.body.createDiv({ cls: `vk-cheer${c.big ? " is-big" : ""}`, attr: { "aria-hidden": "true" } });
  current = card;
  const open = petalsFor(c.to);
  flower(card.createDiv({ cls: "vk-cheer-flower" }), PETALS, Math.max(0, Math.min(petalsFor(c.from), open - 1)), open, still);
  const words = card.createDiv({ cls: "vk-cheer-words" });
  words.createDiv({ cls: "vk-cheer-head", text: c.head });
  words.createDiv({ cls: "vk-cheer-what", text: c.what });
  if (c.note) words.createDiv({ cls: "vk-cheer-note", text: c.note });
  win.navigator.vibrate?.(c.big ? [20, 60, 20] : 15);
  if (!still) {
    card.animate([{ transform: "translate(-50%, 20px) scale(0.92)", opacity: 0 }, { transform: "translate(-50%, 0) scale(1)", opacity: 1 }], { duration: 420, easing: SETTLE });
    const layer = air(doc, 5e3);
    const from = at ?? card.getBoundingClientRect();
    lift(layer, from.left + from.width / 2, from.top + from.height / 2, c.big ? 18 : 14, c.big ? 170 : 120);
    if (c.big) shower(layer, win.innerWidth, win.innerHeight);
  }
  win.setTimeout(() => {
    if (still) card.remove();
    else card.animate([{ opacity: 1 }, { opacity: 0, transform: "translate(-50%, 12px)" }], { duration: 220, easing: "ease-in", fill: "forwards" }).addEventListener("finish", () => card.remove());
  }, c.big ? 4200 : 2800);
}

// .obsidian/plugins/work-os-logger/src/ui.ts
function h(parent, tag, cls, text) {
  const el = parent.ownerDocument.createElement(tag);
  if (cls) el.className = cls;
  if (text !== void 0) el.textContent = text;
  parent.appendChild(el);
  return el;
}
function meter(parent, value, max, label) {
  const track = h(parent, "div", "wos-meter");
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-label", label);
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", String(max));
  track.setAttribute("aria-valuenow", String(Math.min(value, max)));
  const fillEl = h(track, "div", "wos-meter-fill");
  fillEl.style.width = `${max <= 0 ? 0 : Math.min(100, Math.round(value / max * 100))}%`;
}
function trend(now, before) {
  return now > before ? "\u25B2" : now < before ? "\u25BC" : "=";
}
function renderScore(root, s) {
  root.textContent = "";
  root.classList.add("wos-board");
  const tiles = h(root, "div", "wos-tiles");
  const tile = (label, value, sub) => {
    const t = h(tiles, "div", "wos-tile");
    h(t, "div", "wos-tile-label", label);
    h(t, "div", "wos-tile-value", value);
    h(t, "div", "wos-tile-sub", sub);
    return t;
  };
  const today = tile("Today", fmtDur(s.today), `${s.sessions} session${s.sessions === 1 ? "" : "s"} \xB7 yesterday ${fmtDur(s.yesterday)} ${trend(s.today, s.yesterday)}`);
  meter(today, s.today, s.goal, "Daily goal");
  h(today, "div", "wos-tile-sub", s.today >= s.goal ? `Goal of ${fmtDur(s.goal)} reached \u{1F3AF}` : `${fmtDur(s.goal - s.today)} to the ${fmtDur(s.goal)} goal`);
  tile("Streak", `\u{1F525} ${s.streak}`, `day${s.streak === 1 ? "" : "s"} in a row \xB7 best ${s.best}`);
  tile("This week", fmtDur(s.week), `last week ${fmtDur(s.lastWeek)} ${trend(s.week, s.lastWeek)} \xB7 ${s.weekDone} task${s.weekDone === 1 ? "" : "s"} finished`);
  const lv = tile(`Level ${s.level}`, fmtDur(s.levelInto), `${fmtDur(s.levelNeed - s.levelInto)} to Level ${s.level + 1}`);
  meter(lv, s.levelInto, s.levelNeed, "Level progress");
  const inbox = tile("Inbox", s.inbox > 0 ? `\u{1F4E5} ${s.inbox}` : "\u{1F4ED} 0", s.inbox > 0 ? "waiting \xB7 Menu \u2192 P to clear" : "empty");
  if (s.inbox > 0) inbox.classList.add("wos-attention");
  const lower = h(root, "div", "wos-lower");
  const week = h(lower, "div", "wos-panel");
  h(week, "div", "wos-panel-title", "Last 7 days");
  const chart = h(week, "div", "wos-chart");
  const max = Math.max(s.goal, ...s.last7.map((d) => d.mins));
  for (const d of s.last7) {
    const col = h(chart, "div", "wos-col" + (d.isToday ? " is-today" : ""));
    h(col, "div", "wos-col-value", d.mins ? fmtDur(d.mins) : "");
    const barWrap = h(col, "div", "wos-col-track");
    const b = h(barWrap, "div", "wos-col-bar");
    b.style.height = `${max <= 0 ? 0 : Math.round(d.mins / max * 100)}%`;
    h(col, "div", "wos-col-label", d.label);
  }
  const proj = h(lower, "div", "wos-panel");
  h(proj, "div", "wos-panel-title", "This week by project");
  if (s.projects.length === 0) {
    h(proj, "div", "wos-empty", "Nothing logged yet this week. Open the menu and start a task.");
  } else {
    const top = s.projects[0][1];
    for (const [name, mins] of s.projects) {
      const row = h(proj, "div", "wos-row");
      h(row, "div", "wos-row-name", name);
      const track = h(row, "div", "wos-row-track");
      h(track, "div", "wos-row-bar").style.width = `${Math.round(mins / top * 100)}%`;
      h(row, "div", "wos-row-value", fmtDur(mins));
    }
  }
  if (s.kinds.length) {
    h(proj, "div", "wos-panel-title wos-gap", "This week by activity");
    const topK = s.kinds[0][1];
    for (const [name, mins] of s.kinds) {
      const row = h(proj, "div", "wos-row");
      h(row, "div", "wos-row-name", name);
      const track = h(row, "div", "wos-row-track");
      h(track, "div", "wos-row-bar").style.width = `${Math.round(mins / topK * 100)}%`;
      h(row, "div", "wos-row-value", fmtDur(mins));
    }
  }
  if (s.doneToday.length) {
    h(proj, "div", "wos-panel-title wos-gap", "Finished today");
    for (const d of s.doneToday) h(proj, "div", "wos-done", `\u2705 ${d}`);
  }
}
function renderMenu(root, status, items, onPick, version = "") {
  root.textContent = "";
  root.classList.add("wos-menu");
  h(root, "div", "wos-menu-status", status);
  const groups = [];
  for (const it of items) if (!groups.includes(it.group)) groups.push(it.group);
  groups.forEach((g, gi) => {
    h(root, "div", "wos-menu-group", g);
    const grid = h(root, "div", gi === 0 ? "wos-menu-grid" : "wos-menu-grid is-secondary");
    for (const it of items.filter((x) => x.group === g)) {
      const b = h(grid, "button", "wos-menu-item");
      b.type = "button";
      h(b, "kbd", "wos-key", it.key.toUpperCase());
      const text = h(b, "span", "wos-menu-text");
      h(text, "span", "wos-menu-label", it.label);
      if (it.hint) h(text, "span", "wos-menu-hint", it.hint);
      b.addEventListener("click", () => onPick(it));
    }
  });
  h(root, "div", "wos-menu-foot", `Press the letter, or tap. Esc closes.${version ? ` \xB7 add-on version ${version}` : ""}`);
}
function renderFilterBar(root, today, bar) {
  const wrap = h(root, "div", "wos-task-filter");
  wrap.setAttribute("role", "group");
  wrap.setAttribute("aria-label", "Show tasks by date");
  const options = [
    ["All", { mode: "all" }],
    ["Today + late", { mode: "soon" }],
    ["This week", { mode: "week" }]
  ];
  for (const [label, f] of options) {
    const b = h(wrap, "button", "wos-filter-btn", label);
    b.type = "button";
    const on = bar.current.mode === f.mode;
    b.setAttribute("aria-pressed", String(on));
    if (on) b.classList.add("is-active");
    b.addEventListener("click", () => bar.onChange(f));
  }
  const lab = h(wrap, "label", "wos-filter-date");
  h(lab, "span", void 0, "On date");
  const input = h(lab, "input");
  input.type = "date";
  input.value = bar.current.mode === "on" ? bar.current.date : today;
  if (bar.current.mode === "on") lab.classList.add("is-active");
  input.addEventListener("change", () => {
    if (/^\d{4}-\d\d-\d\d$/.test(input.value)) bar.onChange({ mode: "on", date: input.value });
  });
}
function renderTaskList(root, today, sections, footer, filter) {
  root.textContent = "";
  root.classList.add("wos-tasks");
  if (filter) renderFilterBar(root, today, filter);
  for (const sec of sections) {
    const count = sec.groups.reduce((n, g) => n + g.rows.length, 0);
    h(root, "div", "wos-tasks-title", `${sec.title} \xB7 ${count}`);
    if (count === 0) {
      h(root, "div", "wos-empty", sec.empty);
      continue;
    }
    for (const g of sec.groups) {
      if (g.rows.length === 0) continue;
      const box = h(root, "div", "wos-panel wos-task-group");
      h(box, "div", "wos-panel-title", g.name);
      for (const r of g.rows) {
        const row = h(box, "div", "wos-task-row" + (r.done ? " is-done" : ""));
        const cb = h(row, "input", "task-list-item-checkbox wos-task-check");
        cb.type = "checkbox";
        cb.checked = r.done;
        cb.setAttribute("aria-label", `Mark "${r.title}" ${r.done ? "not done" : "done"}`);
        cb.addEventListener("click", (e) => {
          e.preventDefault();
          r.onToggle(cb.getBoundingClientRect());
        });
        const pr = PRIORITIES.find((p) => p.id === r.priority);
        if (pr) {
          const badge = h(row, "span", `wos-task-prio is-${pr.id}`, pr.emoji);
          badge.setAttribute("role", "img");
          badge.setAttribute("aria-label", `${pr.label} priority`);
          badge.title = `${pr.label} priority`;
        }
        const text = h(row, "button", "wos-task-text");
        text.type = "button";
        h(text, "span", "wos-task-name", r.title);
        if (r.sub) h(text, "span", "wos-task-sub", r.sub);
        text.addEventListener("click", () => r.onOpen());
        if (r.due) h(row, "span", "wos-task-due" + (r.due < today ? " is-late" : r.due === today ? " is-today" : ""), r.due === today ? "today" : r.due);
      }
    }
  }
  if (footer) root.appendChild(footer);
}
var WRITE_TO = [
  { id: "both", label: "Both" },
  { id: "task", label: "Task note" },
  { id: "daily", label: "Today's note" }
];
var FOCUS = [
  { id: 15, label: "15m" },
  { id: 25, label: "25m" },
  { id: 45, label: "45m" },
  { id: 60, label: "1h" },
  { id: 0, label: "No limit" }
];
function field(parent, label, cls = "") {
  const l = h(parent, "label", `wos-q-field ${cls}`.trim());
  h(l, "span", "wos-q-label", label);
  return l;
}
function choiceRow(parent, label, items, value, onPick) {
  const wrap = h(parent, "div", "wos-q-field");
  h(wrap, "span", "wos-q-label", label);
  const seg = h(wrap, "div", "wos-q-seg");
  seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-label", label);
  let cur = value;
  const btns = [];
  const paint = () => btns.forEach((b, i) => {
    const on = items[i]?.id === cur;
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-checked", String(on));
  });
  items.forEach((it) => {
    const b = h(seg, "button", "wos-q-seg-btn", it.label);
    b.type = "button";
    b.setAttribute("role", "radio");
    b.addEventListener("click", () => {
      cur = it.id;
      paint();
      onPick(it.id);
    });
    btns.push(b);
  });
  paint();
  return wrap;
}
function renderSession(root, s, onSubmit, onMore, attachTaskPicker) {
  root.textContent = "";
  root.classList.add("wos-quick");
  let task = s.task;
  let taskLabel = s.taskLabel;
  let taskIn = null;
  if (s.running) {
    h(root, "div", "wos-q-running", `\u25B6 Now: ${s.running.title}`);
  } else {
    const tf = field(root, "Task (any note)");
    const row = h(tf, "div", "wos-q-taskrow");
    const input = h(row, "input", "wos-q-task");
    taskIn = input;
    input.type = "text";
    input.value = taskLabel;
    input.placeholder = "No task: today\u2019s note only. Type to pick any note";
    input.autocomplete = "off";
    const clear = h(row, "button", "wos-q-clear", "\u2715");
    clear.type = "button";
    clear.setAttribute("aria-label", "No task");
    const set = (path, label) => {
      task = path;
      taskLabel = label;
      input.value = label;
      clear.hidden = !path;
      sync();
    };
    clear.hidden = !task;
    clear.addEventListener("click", () => set("", ""));
    attachTaskPicker?.(input, set);
    input.addEventListener("blur", () => {
      window.setTimeout(() => {
        if (input.value.trim() === "") set("", "");
        else if (input.value !== taskLabel) input.value = taskLabel;
      }, 150);
    });
  }
  const whatField = field(root, s.running ? "What are you doing?" : "What will you do?");
  const whatLabel = whatField.querySelector(".wos-q-label");
  const text = h(whatField, "input", "wos-q-text");
  text.type = "text";
  text.value = s.text;
  text.placeholder = "One short line, e.g. write the first 3 lines";
  text.setAttribute("enterkeyhint", "go");
  text.autocomplete = "off";
  const times = h(root, "div", "wos-q-times");
  const startIn = h(field(times, s.running ? "Started" : "Start"), "input");
  startIn.type = "time";
  startIn.value = s.start;
  const endIn = h(field(times, "End (optional)"), "input");
  endIn.type = "time";
  let focus = FOCUS.some((f) => f.id === s.focus) ? s.focus : 25;
  const focusRow = s.running ? null : choiceRow(root, "Focus for", FOCUS, focus, (v) => focus = v);
  let writeTo = s.writeTo;
  const writeRow = choiceRow(root, "Write to", WRITE_TO, writeTo, (w) => writeTo = w);
  const err = h(root, "div", "wos-q-error");
  err.setAttribute("aria-live", "polite");
  const btns = h(root, "div", "wos-q-buttons");
  if (onMore) {
    const more = h(btns, "button", "wos-q-more", "\u2630 More");
    more.type = "button";
    more.setAttribute("aria-label", "More actions (the full menu)");
    more.addEventListener("click", onMore);
  }
  let keep = null;
  if (s.running) {
    keep = h(btns, "button", "wos-q-keep", "Save, keep going");
    keep.type = "button";
  }
  const main = h(btns, "button", "mod-cta wos-q-main");
  main.type = "button";
  const sync = () => {
    const ended = endIn.value !== "";
    main.textContent = s.running ? "\u23F9 Stop" : ended ? "\u2714 Save" : "\u25B6 Start";
    if (whatLabel && !s.running) whatLabel.textContent = ended ? "What did you do?" : "What will you do?";
    if (focusRow) focusRow.hidden = ended;
    writeRow.hidden = s.running ? !s.running.isTask : task === "";
  };
  endIn.addEventListener("input", sync);
  sync();
  const submit = (keepRunning) => {
    const t = text.value.trim();
    if (t.length < 2) {
      err.textContent = "Write one short line about what you will do.";
      text.focus();
      return;
    }
    if (!/^\d\d:\d\d$/.test(startIn.value)) {
      err.textContent = "Please fill in the start time.";
      return;
    }
    if (endIn.value && endIn.value <= startIn.value) {
      err.textContent = "The end time must be after the start time.";
      endIn.focus();
      return;
    }
    err.textContent = "";
    onSubmit({ task, writeTo, focus, day: s.day, start: startIn.value, end: endIn.value, text: t, keepRunning });
  };
  main.addEventListener("click", () => submit(false));
  keep?.addEventListener("click", () => submit(true));
  root.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target !== taskIn && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLSelectElement)) {
      e.preventDefault();
      submit(false);
    }
  });
  return text;
}
function renderActivity(root, kinds, placeholder, onPick) {
  root.textContent = "";
  root.classList.add("wos-activity");
  const input = h(root, "input", "wos-activity-input");
  input.type = "text";
  input.placeholder = placeholder;
  input.setAttribute("aria-label", "What exactly (optional)");
  h(root, "div", "wos-menu-group", "Tap what kind of work it is (Enter = the first one)");
  const grid = h(root, "div", "wos-menu-grid");
  kinds.forEach((k, i) => {
    const b = h(grid, "button", "wos-menu-item");
    b.type = "button";
    h(b, "span", "wos-kind-emoji", k.emoji);
    h(b, "span", "wos-menu-label", k.label);
    b.addEventListener("click", () => onPick(i, input.value.trim()));
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onPick(0, input.value.trim());
    }
  });
  return input;
}
function renderAddTask(root, s, onSubmit, attachPicker) {
  root.textContent = "";
  root.classList.add("wos-quick");
  const name = h(field(root, "New task (start with a verb)"), "input", "wos-q-text");
  name.type = "text";
  name.placeholder = "e.g. Call the supplier about prices";
  name.autocomplete = "off";
  name.setAttribute("enterkeyhint", "done");
  let addTo = s.addTo;
  let addToLabel = s.addToLabel;
  const tf = field(root, "Add to (any note, remembered)");
  const row = h(tf, "div", "wos-q-taskrow");
  const where = h(row, "input", "wos-q-task");
  where.type = "text";
  where.value = addToLabel;
  where.placeholder = "Tasks list (default). Type to pick any note";
  where.autocomplete = "off";
  const clear = h(row, "button", "wos-q-clear", "\u2715");
  clear.type = "button";
  clear.setAttribute("aria-label", "Use the default Tasks list");
  const set = (path, label) => {
    addTo = path;
    addToLabel = label;
    where.value = label;
    clear.hidden = !path;
  };
  clear.hidden = !addTo;
  clear.addEventListener("click", () => set("", ""));
  attachPicker?.(where, set);
  where.addEventListener("blur", () => {
    window.setTimeout(() => {
      if (where.value.trim() === "") set("", "");
      else if (where.value !== addToLabel) where.value = addToLabel;
    }, 150);
  });
  const box = h(root, "label", "wos-q-check");
  const cb = h(box, "input");
  cb.type = "checkbox";
  cb.checked = s.makeNote;
  h(box, "span", void 0, "Make a task note (with the 7 steps)");
  const err = h(root, "div", "wos-q-error");
  err.setAttribute("aria-live", "polite");
  const btns = h(root, "div", "wos-q-buttons");
  const startBtn = h(btns, "button", "wos-q-keep", s.running ? "\u25B6 Add and switch (come back after)" : "\u25B6 Add and start");
  startBtn.type = "button";
  const addBtn = h(btns, "button", "mod-cta wos-q-main", "\u{1F4DD} Add");
  addBtn.type = "button";
  const submit = (start) => {
    const n = name.value.trim();
    if (n.length < 2) {
      err.textContent = "Type the task first.";
      name.focus();
      return;
    }
    onSubmit({ name: n, addTo, makeNote: cb.checked, start });
  };
  addBtn.addEventListener("click", () => submit(false));
  startBtn.addEventListener("click", () => submit(true));
  root.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target !== where && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      submit(false);
    }
  });
  return name;
}
function renderJot(root, s, onSubmit, attachPicker) {
  root.textContent = "";
  root.classList.add("wos-quick");
  const text = h(field(root, "What did you do?"), "input", "wos-q-text");
  text.type = "text";
  text.placeholder = "e.g. called the supplier, or 3:00 ate lunch";
  text.autocomplete = "off";
  text.setAttribute("enterkeyhint", "done");
  const extras = h(root, "div", "wos-q-times");
  const timeField = field(extras, "At (optional, empty = now)");
  const timeRow = h(timeField, "div", "wos-q-taskrow");
  const timeIn = h(timeRow, "input");
  timeIn.type = "time";
  const nowBtn = h(timeRow, "button", "wos-q-clear", "\u2715");
  nowBtn.type = "button";
  nowBtn.setAttribute("aria-label", "Clear the time (use now)");
  const syncNow = () => nowBtn.hidden = timeIn.value === "";
  timeIn.addEventListener("input", syncNow);
  nowBtn.addEventListener("click", () => {
    timeIn.value = "";
    syncNow();
    text.focus();
  });
  syncNow();
  const tagsIn = h(field(extras, "Tags (optional)"), "input");
  tagsIn.type = "text";
  tagsIn.placeholder = "e.g. call idea";
  tagsIn.autocomplete = "off";
  let task = s.task;
  let taskLabel = s.taskLabel;
  let writeTo = s.writeTo;
  const tf = field(root, "Task (any note, remembered)");
  const row = h(tf, "div", "wos-q-taskrow");
  const where = h(row, "input", "wos-q-task");
  where.type = "text";
  where.value = taskLabel;
  where.placeholder = "No task: today's note only. Type to pick any note";
  where.autocomplete = "off";
  const clear = h(row, "button", "wos-q-clear", "\u2715");
  clear.type = "button";
  clear.setAttribute("aria-label", "No task");
  const writeRow = choiceRow(root, "Write to", WRITE_TO, writeTo, (w) => writeTo = w);
  const set = (path, label) => {
    task = path;
    taskLabel = label;
    where.value = label;
    clear.hidden = !path;
    writeRow.hidden = !path;
  };
  set(task, taskLabel);
  clear.addEventListener("click", () => set("", ""));
  attachPicker?.(where, set);
  where.addEventListener("blur", () => {
    window.setTimeout(() => {
      if (where.value.trim() === "") set("", "");
      else if (where.value !== taskLabel) where.value = taskLabel;
    }, 150);
  });
  const err = h(root, "div", "wos-q-error");
  err.setAttribute("aria-live", "polite");
  const btns = h(root, "div", "wos-q-buttons");
  const save = h(btns, "button", "mod-cta wos-q-main", "\u2714 Save");
  save.type = "button";
  const submit = () => {
    const t = text.value.trim();
    if (!t) {
      err.textContent = "Type what happened first.";
      text.focus();
      return;
    }
    onSubmit({ text: t, time: timeIn.value, tags: tagsIn.value.trim(), task, writeTo });
  };
  save.addEventListener("click", submit);
  root.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target !== where && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      submit();
    }
  });
  return text;
}

// .obsidian/plugins/work-os-logger/src/main.ts
var TIMER_EVENT = "work-os:timer";
var withIntent = (what, intent) => [what, intent ? `\u{1F3AF} ${intent}` : ""].filter(Boolean).join(" \xB7 ");
var asWords = (name) => name.replace(/_/g, " ");
var timerKey = (t) => [t.path, t.start, t.kind, t.activity ?? "", t.label ?? "", t.target ?? 0, t.intent ?? ""].join("|");
var DEFAULT_FOLDERS = {
  daily: "02_Journal/Daily",
  weekly: "02_Journal/Weekly",
  tasks: "04_Tasks",
  projects: "03_Projects",
  templates: "90_Templates",
  inbox: "01_Inbox",
  meetings: "07_People/Meetings",
  archive: "99_Archive",
  system: "00_Home"
};
var F = {
  home: "",
  inboxFolder: "",
  inbox: "",
  archive: "",
  now: "",
  daily: "",
  tasksFile: "",
  looseTasks: "",
  projects: "",
  projectsIndex: "",
  allTasks: "",
  history: "",
  weekly: "",
  meetings: "",
  templates: ""
};
function cleanFolder(s) {
  const p = (0, import_obsidian2.normalizePath)(s.trim());
  return p === "/" ? "" : p.replace(/^\/+|\/+$/g, "");
}
function pre(folder) {
  return folder ? `${folder}/` : "";
}
function inFolder(folder, name) {
  return folder ? `${folder}/${name}` : name;
}
function applyFolders(f) {
  Object.assign(F, {
    home: inFolder(f.system, "Home.md"),
    now: inFolder(f.system, "Now.md"),
    history: inFolder(f.system, "File_History.md"),
    inboxFolder: f.inbox,
    inbox: inFolder(f.inbox, "Inbox.md"),
    archive: f.archive,
    daily: f.daily,
    weekly: f.weekly,
    tasksFile: inFolder(f.tasks, "Tasks.md"),
    looseTasks: f.tasks,
    allTasks: inFolder(f.tasks, "All_Tasks.md"),
    projects: f.projects,
    projectsIndex: inFolder(f.projects, "Projects_Index.md"),
    meetings: f.meetings,
    templates: f.templates
  });
}
var STARTER = {
  home: "# Home\n\n```work-os\n```\n\n## All tasks\n```work-os-tasks\n```\n",
  allTasks: "# All Tasks\n\n```work-os-tasks\n```\n",
  tasksFile: "---\ntype: tasks\n---\n# Tasks\n\n## Now (max 3)\n- [ ] \n\n## Next (this week)\n- [ ] \n\n## Waiting on someone\n- [ ] \n\n## Later / Someday\n- [ ] \n"
};
var TIME_LOG = "## Time Log";
var LEGACY_DAILY = "01 Daily";
var LEGACY_REVIEWS = ["04 Reviews/Weekly", "04 Reviews/Monthly", "04 Reviews/Quarterly", "04 Reviews/Yearly"];
var DATE_NAME = /^\d{4}-\d\d-\d\d$/;
var INBOX_ITEMS = "## Items";
var OTHER = "Other (type a name)";
var NONE = "No project";
var TO_INBOX = "Inbox (decide later)";
var SAMPLE_MARK = "(sample)";
var GATHER = "## 2 Gather";
var JOTS = "## Notes as I go";
function tagList(raw) {
  const seen = /* @__PURE__ */ new Set();
  for (const part of raw.split(/[\s,]+/)) {
    const t = part.replace(/^#+/, "").replace(/[^\p{L}\p{N}_\-/]/gu, "");
    if (t && !/^\d+$/.test(t)) seen.add(`#${t}`);
  }
  return Array.from(seen).join(" ");
}
var TASK_TIMER = "Task Timer";
var QUICK_LOG = "Quick Log";
var MENU_NAME = "Work OS Menu";
var QUICK_MARK = "\u{1F4DD}";
var LOG_TO = [
  { id: "both", label: "Both: task note and daily note" },
  { id: "task", label: "Task note only (not counted on the scoreboard)" },
  { id: "daily", label: "Daily note only (task note's total not updated)" }
];
var INTERRUPT_TYPES = ["\u{1F4DE} A call", "\u{1F4AC} A message", "\u{1F91D} A person", "\u26A1 Something else"];
function backOf(r) {
  if (r.activity === "interrupt") return r.back ?? null;
  return { path: r.path, title: r.title, activity: r.activity ?? "work", label: r.label ?? "", intent: r.intent ?? "" };
}
var DEFAULTS = {
  dailyGoalMins: 240,
  capMins: 180,
  skipWeekends: true,
  meetingSeries: ["Weekly Team Meeting", "1-1"],
  logTo: "both",
  focusMins: 25,
  folders: { ...DEFAULT_FOLDERS },
  dailyFormat: "YYYY-MM-DD",
  dailyTemplate: "",
  logHeading: TIME_LOG,
  notesHeading: JOTS,
  newestFirst: false,
  addTo: "",
  makeTaskNote: true,
  jotTask: null,
  jotWriteTo: "both",
  quickUnder: "log",
  checkInMins: 15,
  focusBanner: true,
  celebrate: true
};
var FALLBACK = {
  Inbox: `# Inbox

${INBOX_ITEMS}
`,
  Daily: `---
type: daily
date: {{date}}
---
# {{date}}

## One Thing (today is a success if...)
- 

${TIME_LOG}

${JOTS}

## Status update
%% status:start %%
%% status:end %%

## Shutdown
- [ ] What pulled me away today? \u2192 
- [ ] Tomorrow's One Thing chosen
`,
  "Task Note": `---
type: task
status: todo
project: "{{project}}"
created: {{date}}
actual_mins: 0
---
# {{title}}

**Asked:** {{asked}}

${TIME_LOG}
`,
  Meeting: `---
type: meeting
date: {{date}}
series: "{{series}}"
---
# {{title}}

Previous: {{previous}}

## Open actions from last time
{{carryover}}

## Notes
- 

## Actions
- [ ] 

${TIME_LOG}
`,
  Project: `---
type: project
status: active
start: {{date}}
---
# {{title}}

## Tasks

${TIME_LOG}
`,
  "Project Info": `# {{title}}: Info & Messages

## Log
`,
  "Project Learning": `# {{title}}: Learning Notes
`,
  "Project Explain": `# {{title}}: Explain It
`,
  "Weekly Review": `# Week of {{date}}

%% week:start %%
%% week:end %%
`
};
var PROJECT_PARTS = ["Info", "Learning", "Explain"];
var LEGACY_TEMPLATE = {
  "Project Info": "Project Info & Messages",
  "Project Learning": "Project Learning Notes",
  "Project Explain": "Project Explain It"
};
function toMins(ms) {
  return ms < 15e3 ? 0 : Math.max(1, Math.round(ms / 6e4));
}
function fill(tpl, vars) {
  return tpl.replace(/\{\{(\w+(?::[^}]*)?)\}\}/g, (m, k) => k in vars ? vars[k] : m);
}
function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function oneLine(s) {
  return s.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join(" / ");
}
var PromptModal = class extends import_obsidian2.Modal {
  /** With `optional`, an empty answer is accepted and Esc submits "" too, so the flow always continues. */
  constructor(app, heading, onSubmit, optional = false) {
    super(app);
    this.heading = heading;
    this.onSubmit = onSubmit;
    this.optional = optional;
    __publicField(this, "done", false);
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.createEl("h3", { text: this.heading });
    const input = contentEl.createEl("input", { type: "text" });
    input.style.width = "100%";
    input.setAttribute("aria-label", this.heading);
    const submit = () => {
      const v = input.value.trim();
      if (!v && !this.optional || this.done) return;
      this.done = true;
      this.close();
      this.onSubmit(v);
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submit();
      }
    });
    const btn = contentEl.createEl("button", { text: this.optional ? "OK (or skip)" : "OK", cls: "mod-cta" });
    btn.style.marginTop = "12px";
    btn.addEventListener("click", submit);
    window.setTimeout(() => input.focus(), 0);
  }
  onClose() {
    this.contentEl.empty();
    if (this.optional && !this.done) {
      this.done = true;
      this.onSubmit("");
    }
  }
};
var PickModal = class extends import_obsidian2.FuzzySuggestModal {
  constructor(app, items, label, placeholder, onPick) {
    super(app);
    this.items = items;
    this.label = label;
    this.onPick = onPick;
    this.setPlaceholder(placeholder);
  }
  getItems() {
    return this.items;
  }
  getItemText(item) {
    return this.label(item);
  }
  onChooseItem(item) {
    this.onPick(item);
  }
};
var PICKABLE = KINDS.filter((k) => k.id !== "interrupt");
var ActivityModal = class extends import_obsidian2.Modal {
  constructor(app, heading, onPick, onSkip) {
    super(app);
    this.heading = heading;
    this.onPick = onPick;
    this.onSkip = onSkip;
    __publicField(this, "picked", false);
  }
  onOpen() {
    this.titleEl.setText(this.heading);
    const input = renderActivity(this.contentEl, PICKABLE.map((k) => ({ emoji: k.emoji, label: k.label })), "What exactly? (optional, e.g. read the error logs)", (i, text) => {
      if (this.picked) return;
      this.picked = true;
      this.close();
      this.onPick(PICKABLE[i].id, text);
    });
    window.setTimeout(() => input.focus(), 0);
  }
  onClose() {
    this.contentEl.empty();
    if (!this.picked) {
      this.picked = true;
      this.onSkip();
    }
  }
};
var ForgotModal = class extends import_obsidian2.Modal {
  constructor(app, title, mins, onPick) {
    super(app);
    this.title = title;
    this.mins = mins;
    this.onPick = onPick;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.createEl("h3", { text: `Timer ran ${fmtDur(this.mins)}` });
    contentEl.createEl("p", { text: `On "${this.title}". Was it left running? Pick what to log.` });
    const options = [
      [`Log all ${fmtDur(this.mins)}`, this.mins],
      ["Log 2h", 120],
      ["Log 1h", 60],
      ["Log 30m", 30],
      ["Log nothing", null]
    ];
    for (const [label, value] of options) {
      const b = contentEl.createEl("button", { text: label });
      b.style.margin = "4px";
      b.addEventListener("click", () => {
        this.close();
        this.onPick(value);
      });
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
var TaskSuggest = class extends import_obsidian2.AbstractInputSuggest {
  constructor(app, input, find, onPick) {
    super(app, input);
    this.find = find;
    this.onPick = onPick;
  }
  getSuggestions(query) {
    return this.find(query);
  }
  renderSuggestion(file, el) {
    el.createDiv({ text: file.basename });
    const folder = file.parent && !file.parent.isRoot() ? file.parent.path : "";
    if (folder) el.createEl("small", { text: folder, cls: "wos-suggest-folder" });
  }
  selectSuggestion(file) {
    this.onPick(file.path, file.basename);
    this.close();
  }
};
var JotModal = class extends import_obsidian2.Modal {
  constructor(app, state, onDone, find) {
    super(app);
    this.state = state;
    this.onDone = onDone;
    this.find = find;
  }
  onOpen() {
    this.modalEl.addClass("wos-session-modal");
    this.titleEl.setText(`\u270F\uFE0F ${QUICK_LOG}`);
    const input = renderJot(
      this.contentEl,
      this.state,
      (v) => {
        this.close();
        this.onDone(v);
      },
      (el, onPick) => new TaskSuggest(this.app, el, this.find, onPick)
    );
    if (!import_obsidian2.Platform.isMobile) window.setTimeout(() => input.focus(), 0);
  }
  onClose() {
    this.contentEl.empty();
  }
};
var AddTaskModal = class extends import_obsidian2.Modal {
  constructor(app, state, onDone, find) {
    super(app);
    this.state = state;
    this.onDone = onDone;
    this.find = find;
  }
  onOpen() {
    this.modalEl.addClass("wos-session-modal");
    this.titleEl.setText("New task");
    const input = renderAddTask(
      this.contentEl,
      this.state,
      (v) => {
        this.close();
        this.onDone(v);
      },
      (el, onPick) => new TaskSuggest(this.app, el, this.find, onPick)
    );
    if (!import_obsidian2.Platform.isMobile) window.setTimeout(() => input.focus(), 0);
  }
  onClose() {
    this.contentEl.empty();
  }
};
var SessionModal = class extends import_obsidian2.Modal {
  constructor(app, state, onDone, onMore, find) {
    super(app);
    this.state = state;
    this.onDone = onDone;
    this.onMore = onMore;
    this.find = find;
  }
  onOpen() {
    this.modalEl.addClass("wos-session-modal");
    this.titleEl.setText(this.state.running ? `\u23F1 ${TASK_TIMER}: timing now` : `\u23F1 ${TASK_TIMER}`);
    const input = renderSession(
      this.contentEl,
      this.state,
      (v) => {
        this.close();
        this.onDone(v);
      },
      this.onMore ? () => {
        this.close();
        this.onMore?.();
      } : void 0,
      (input2, onPick) => {
        const find = this.find;
        if (find) new TaskSuggest(this.app, input2, find, onPick);
      }
    );
    if (!import_obsidian2.Platform.isMobile) window.setTimeout(() => input.focus(), 0);
  }
  onClose() {
    this.contentEl.empty();
  }
};
var OutcomeModal = class extends import_obsidian2.Modal {
  constructor(app, promise, onPick) {
    super(app);
    this.promise = promise;
    this.onPick = onPick;
    __publicField(this, "picked", false);
  }
  onOpen() {
    this.titleEl.setText("Did you do it?");
    const { contentEl } = this;
    contentEl.addClass("wos-quick");
    contentEl.createEl("div", { cls: "wos-q-running", text: `You said: ${this.promise}` });
    const row = contentEl.createDiv({ cls: "wos-q-buttons" });
    OUTCOMES.forEach((o, i) => {
      const b = row.createEl("button", { text: o.label, cls: i === 0 ? "mod-cta wos-q-main" : "wos-q-main" });
      b.addEventListener("click", () => this.pick(o.mark));
      if (i === 0) window.setTimeout(() => b.focus(), 0);
    });
    contentEl.createEl("div", { cls: "wos-q-label", text: "Be honest: it is only for you. Esc saves without a mark." });
  }
  pick(mark) {
    if (this.picked) return;
    this.picked = true;
    this.close();
    this.onPick(mark);
  }
  onClose() {
    this.contentEl.empty();
    if (!this.picked) {
      this.picked = true;
      this.onPick("");
    }
  }
};
var MenuModal = class extends import_obsidian2.Modal {
  constructor(app, status, items, version = "") {
    super(app);
    this.status = status;
    this.items = items;
    this.version = version;
  }
  onOpen() {
    this.titleEl.setText(MENU_NAME);
    const pick2 = (item) => {
      this.close();
      item.run();
    };
    renderMenu(this.contentEl, this.status, this.items, pick2, this.version);
    for (const item of this.items) {
      this.scope.register([], item.key, () => {
        pick2(item);
        return false;
      });
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
var WorkOSLogger = class extends import_obsidian2.Plugin {
  constructor() {
    super(...arguments);
    __publicField(this, "store", { settings: { ...DEFAULTS }, lastLog: null, focus: null });
    /** When the next focus check-in is due, for the timer that started at `start`. */
    __publicField(this, "nextCheck", null);
    __publicField(this, "checkOpen", false);
    __publicField(this, "bannerEl", null);
    /** The banner was closed for this timer (by its start time); it comes back with the next timer. */
    __publicField(this, "bannerHiddenFor", null);
    __publicField(this, "running", null);
    /** A task set aside with Pause; Menu → C picks it up again. */
    __publicField(this, "paused", null);
    /** The pinned task (Menu → G): start, jot and "log forgotten" use it until it is cleared. */
    __publicField(this, "pin", null);
    __publicField(this, "filters", /* @__PURE__ */ new WeakMap());
    /** Start time of the session whose focus goal was already celebrated, so the 🎯 message shows once. */
    __publicField(this, "goalShown", null);
    __publicField(this, "inboxCount", 0);
    __publicField(this, "todayTotal", 0);
    __publicField(this, "statusEl", null);
    __publicField(this, "dayCache", /* @__PURE__ */ new Map());
    __publicField(this, "boards", /* @__PURE__ */ new Set());
    __publicField(this, "taskLists", /* @__PURE__ */ new Set());
    __publicField(this, "showAll", /* @__PURE__ */ new WeakMap());
    __publicField(this, "listTimer", null);
    __publicField(this, "refreshTimer", null);
    /**
     * For other plugins in this vault (Task Hub). Local calls only: nothing here talks to the network.
     * Everything still goes through the normal timer, so the notes stay the record.
     */
    __publicField(this, "api", {
      version: 1,
      /** What is being timed now, or null. */
      current: () => {
        const r = this.running;
        return r ? { path: r.path, title: r.title, label: r.label ?? "", start: r.start, intent: r.intent ?? "" } : null;
      },
      /** Times a task note; with path null, times today's note with the label (a checkbox task has no note of its own). */
      start: async (path, label) => {
        await this.loadRunning();
        const task = path ? this.file(path) : null;
        if (path && !task) {
          new import_obsidian2.Notice("That task note is gone.");
          return;
        }
        const file = task ?? await this.ensureDaily(this.today());
        await this.startTimer(file, "work", { label });
      },
      /** Stops the timer, the same as Menu → S. */
      stop: async () => {
        await this.loadRunning();
        await this.requestStop(false);
      },
      /** Finishes a task note, the same as Menu → D (stops its timer, ticks its boxes, counts it for the week). Without the flower: the plugin that asked shows its own. */
      finish: async (path) => {
        const f = this.file(path);
        if (!f || this.fm(f).type !== "task") return false;
        await this.finishTaskFile(f, null, false);
        return true;
      },
      /** Makes a task note from the Task Note template, the same as Menu → T, without opening it or starting a timer. */
      createTask: async (name, project) => {
        if (!safeName(name)) return null;
        const file = await this.createTask(name, project, { start: false, open: false });
        return file.path;
      },
      /** Makes a project with all its parts, the same as Menu → N, without opening it. Returns the project's folder name. */
      createProject: async (name) => this.createProject(name, { open: false })
    });
    __publicField(this, "syncTimers", /* @__PURE__ */ new Map());
    __publicField(this, "applyTimer", null);
  }
  async onload() {
    const saved = await this.loadData();
    if (saved) {
      const s = saved.settings ?? {};
      this.store = {
        settings: { ...DEFAULTS, ...s, folders: { ...DEFAULT_FOLDERS, ...s.folders ?? {} } },
        lastLog: saved.lastLog ?? null,
        focus: saved.focus ?? null
      };
    }
    applyFolders(this.store.settings.folders);
    this.addRibbonIcon("timer", `${TASK_TIMER}: start, stop or log time on a task (Ctrl+Shift+K)`, () => this.openQuickLog());
    this.addRibbonIcon("pencil", `${QUICK_LOG}: log an action with its time (Ctrl+Shift+J)`, () => this.jot());
    this.addRibbonIcon("layout-grid", `${MENU_NAME}: everything else (Ctrl+Shift+M)`, () => void this.openMenu());
    this.statusEl = this.addStatusBarItem();
    this.statusEl.addEventListener("click", () => this.openQuickLog());
    this.registerInterval(window.setInterval(() => this.renderStatus(), 15e3));
    this.registerInterval(window.setInterval(() => this.focusTick(), 1e3));
    this.register(() => this.bannerEl?.remove());
    this.addCommand({ id: "focus-check-in-every", name: "Focus: remind me to check in every\u2026", callback: () => this.pickCheckIn() });
    this.addCommand({ id: "focus-check-in-now", name: "Focus: check in now", callback: () => this.running ? this.askFocus(this.running) : new import_obsidian2.Notice("No timer is running.") });
    this.addCommand({
      id: "start-stop-log",
      name: `${TASK_TIMER} (start, stop or log)`,
      hotkeys: [{ modifiers: ["Mod", "Shift"], key: "k" }],
      callback: () => this.openQuickLog()
    });
    this.addCommand({
      id: "open-menu",
      name: `${MENU_NAME} (open)`,
      hotkeys: [{ modifiers: ["Mod", "Shift"], key: "m" }],
      callback: () => void this.openMenu()
    });
    for (const item of this.menuItems()) {
      const hotkeys = item.id === "jot" ? [{ modifiers: ["Mod", "Shift"], key: "j" }] : void 0;
      this.addCommand({ id: item.id, name: item.id === "jot" ? `${QUICK_LOG} (log an action)` : item.label, hotkeys, callback: () => item.run() });
    }
    this.addCommand({ id: "flatten-daily", name: "Move daily notes into the daily notes folder", callback: () => void this.flattenDailies() });
    this.registerMarkdownCodeBlockProcessor("work-os", (_src, el) => {
      this.boards.add(el);
      void this.paint(el);
    });
    this.registerMarkdownCodeBlockProcessor("work-os-tasks", (_src, el) => {
      this.taskLists.add(el);
      void this.paintTaskList(el);
    });
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        this.dayCache.delete(oldPath);
        const r = this.running;
        if (r && r.path === oldPath && file instanceof import_obsidian2.TFile) void this.setRunning({ ...r, path: file.path, title: file.basename });
        const p = this.paused;
        if (p && p.path === oldPath && file instanceof import_obsidian2.TFile) void this.setRunning(this.running, { ...p, path: file.path, title: file.basename });
        if (this.pin?.path === oldPath && file instanceof import_obsidian2.TFile) void this.setRunning(this.running, this.paused, { path: file.path, title: file.basename });
        if (oldPath.startsWith(F.inboxFolder + "/") || file.path.startsWith(F.inboxFolder + "/")) void this.refreshInbox().then(() => this.scheduleRefresh());
      })
    );
    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        if (this.fm(file).type === "task" || this.isDaily(file.path)) this.scheduleSync(file);
        if (this.fm(file).type === "task") this.scheduleRefresh();
      })
    );
    this.registerEvent(this.app.vault.on("delete", (file) => this.onChanged(file.path)));
    this.registerEvent(this.app.vault.on("create", (file) => this.onChanged(file.path)));
    this.registerEvent(this.app.vault.on("modify", (file) => this.onChanged(file.path)));
    this.addSettingTab(new LoggerSettings(this.app, this));
    this.app.workspace.onLayoutReady(() => {
      this.registerEvent(this.app.vault.on("create", (file) => {
        if (file instanceof import_obsidian2.TFile) window.setTimeout(() => void this.onCreated(file), 1500);
      }));
      void (async () => {
        await this.loadRunning();
        await this.refreshInbox();
        await this.refreshAll();
        const r = this.running;
        if (r) new import_obsidian2.Notice(`\u25B6 Timer still running on "${r.title}" since ${hhmm(new Date(r.start))}`);
        else if (this.paused) new import_obsidian2.Notice(`\u23F8 "${this.paused.title}" is paused. Menu \u2192 C continues it.`);
        const nested = this.nestedDailies().length;
        if (nested) {
          const n = new import_obsidian2.Notice(`${nested} journal note${nested === 1 ? " is" : "s are"} still in old folders.
Click here to move them all into ${F.daily}.`, 0);
          n.noticeEl?.addEventListener("click", () => void this.flattenDailies());
        }
      })();
      window.setTimeout(() => this.checkHotkeys(true), 4e3);
    });
  }
  /** Something changed on disk, possibly because sync brought it from the other device. */
  onChanged(path) {
    if (path.endsWith(".md") && path !== F.now) this.scheduleListRefresh();
    if (path === F.now) void this.loadRunning().then(() => this.renderStatus());
    else if (path.startsWith(F.inboxFolder + "/")) void this.refreshInbox().then(() => this.scheduleRefresh());
    else if (this.isDaily(path)) {
      this.dayCache.delete(path);
      this.scheduleRefresh();
    }
  }
  /** Waits until you stop typing for 2 seconds, so totals are never rewritten mid-edit. */
  scheduleSync(file) {
    const prev = this.syncTimers.get(file.path);
    if (prev !== void 0) window.clearTimeout(prev);
    this.syncTimers.set(file.path, window.setTimeout(() => {
      this.syncTimers.delete(file.path);
      if (this.file(file.path)) void this.syncTotals(file);
    }, 2e3));
  }
  scheduleRefresh() {
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      void this.refreshAll();
    }, 600);
  }
  scheduleListRefresh() {
    if (this.taskLists.size === 0) return;
    if (this.listTimer !== null) window.clearTimeout(this.listTimer);
    this.listTimer = window.setTimeout(() => {
      this.listTimer = null;
      void this.paintTaskLists();
    }, 700);
  }
  // ---------- all tasks in one place ----------
  async paintTaskLists() {
    for (const el of Array.from(this.taskLists)) {
      if (!el.isConnected) this.taskLists.delete(el);
      else await this.paintTaskList(el);
    }
  }
  async paintTaskList(el) {
    try {
      const showAll = this.showAll.get(el) ?? false;
      const filter = this.filters.get(el) ?? { mode: "all" };
      const sections = await this.collectTasks(showAll, filter);
      const foot = el.ownerDocument.createElement("div");
      foot.className = "wos-tasks-foot";
      const b = foot.ownerDocument.createElement("button");
      b.type = "button";
      b.textContent = showAll ? "Hide routine checklists" : "Show routine checklists too";
      b.addEventListener("click", () => {
        this.showAll.set(el, !showAll);
        void this.paintTaskList(el);
      });
      foot.appendChild(b);
      renderTaskList(el, this.today(), sections, foot, {
        current: filter,
        onChange: (f) => {
          this.filters.set(el, f);
          void this.paintTaskList(el);
        }
      });
    } catch (e) {
      console.error("Work OS Logger: task list", e);
      el.textContent = "The task list could not be drawn. See the developer console.";
    }
  }
  /** Open task notes, plus every unticked checkbox in every note. Routine checklists are hidden unless asked for. */
  async collectTasks(showAll, filter = { mode: "all" }) {
    const today = this.today();
    const keep = (r) => matchesDate(r.due, filter, today);
    const byPrio = (a, b) => priorityRank(a.priority) - priorityRank(b.priority) || (a.due ?? "9999").localeCompare(b.due ?? "9999");
    const files = this.app.vault.getMarkdownFiles().filter((f) => !f.path.startsWith(F.templates + "/") && !f.path.startsWith(F.archive + "/") && f.path !== F.now);
    const taskNames = new Set(files.filter((f) => this.fm(f).type === "task").map((f) => f.basename));
    const byProject = /* @__PURE__ */ new Map();
    const noteGroups = [];
    const routine = (f, type, heading) => this.isDaily(f.path) && /^(Shutdown|Habits)$/i.test(heading) || type === "task" || type === "project-learning" || type === "project-explain" || /^Clean-up$/i.test(heading);
    for (const f of files) {
      const fm = this.fm(f);
      if (fm.type === "task" && fm.status !== "done") {
        const project = this.projectOf(f) ?? NONE;
        const spent = Number(fm.actual_mins) || 0;
        const status = String(fm.status ?? "todo");
        const row = {
          key: f.path,
          title: f.basename,
          sub: `${status}${spent ? ` \xB7 ${fmtDur(spent)} spent` : ""}${this.running?.path === f.path ? " \xB7 \u25B6 timing now" : ""}`,
          due: fm.due ? String(fm.due).slice(0, 10) : null,
          priority: parsePriority(fm.priority),
          done: false,
          onToggle: (at) => void this.finishTaskFile(f, at),
          onOpen: () => void this.openFile(f)
        };
        if (keep(row)) {
          const list = byProject.get(project) ?? [];
          list.push(row);
          byProject.set(project, list);
        }
      }
      const content = await this.app.vault.cachedRead(f);
      if (!/\[ \]/.test(content)) continue;
      const rows = [];
      for (const it of parseCheckboxes(content)) {
        if (it.done) continue;
        const only = /^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(it.text.trim());
        if (only && taskNames.has(only[1])) continue;
        if (!showAll && routine(f, fm.type, it.heading)) continue;
        const row = {
          key: `${f.path}:${it.line}`,
          title: plainText(stripTaskMarks(it.text)),
          sub: it.heading,
          due: dueOf(it.text),
          priority: priorityOfText(it.text),
          done: false,
          onToggle: (at) => void this.toggleCheckbox(f, it.line, it.text, at),
          onOpen: () => void this.openAt(f, it.line)
        };
        if (keep(row)) rows.push(row);
      }
      if (rows.length === 0) continue;
      rows.sort(byPrio);
      const daily = this.isDaily(f.path);
      noteGroups.push({ group: { name: daily ? `Day ${f.basename}` : f.basename, rows }, sort: daily ? `0-${f.basename}` : `1-${f.basename}` });
    }
    for (const rows of byProject.values()) rows.sort((a, b) => byPrio(a, b) || a.title.localeCompare(b.title));
    const projectGroups = Array.from(byProject.entries()).sort((a, b) => a[0] === NONE ? 1 : b[0] === NONE ? -1 : a[0] < b[0] ? -1 : 1).map(([name, rows]) => ({ name, rows }));
    noteGroups.sort((a, b) => {
      const da = a.sort.startsWith("0-"), db = b.sort.startsWith("0-");
      if (da && db) return a.sort < b.sort ? 1 : -1;
      if (da !== db) return da ? -1 : 1;
      return a.sort < b.sort ? -1 : 1;
    });
    const dated = filter.mode !== "all";
    return [
      { title: "Task notes (tick = finished)", empty: dated ? "No task notes with a date in this range. Menu \u2192 Q sets a task's date." : "No open task notes. Menu \u2192 T makes one.", groups: projectGroups },
      { title: "Checkboxes in your notes", empty: dated ? "No checkboxes with a \u{1F4C5} date in this range." : "No open checkboxes anywhere.", groups: noteGroups.map((g) => g.group) }
    ];
  }
  async toggleCheckbox(file, line, text, at) {
    let ok = false;
    await this.edit(file, (c) => {
      const next = setCheckbox(c, line, text, true);
      if (next === null) return c;
      ok = true;
      return next;
    });
    if (ok && this.store.settings.celebrate) blossom(activeDocument, at);
    new import_obsidian2.Notice(ok ? `\u2714 Ticked in ${file.basename}: ${plainText(text)}` : "That line was changed meanwhile, so nothing was ticked. The list has been refreshed.");
    await this.paintTaskLists();
  }
  async openAt(file, line) {
    await this.app.workspace.getLeaf(false).openFile(file, { eState: { line } });
  }
  /** Makes a notice that opens a note (at a line) when clicked. */
  noticeOpening(text, file, findLine, ms = 9e3) {
    const n = new import_obsidian2.Notice(`${text}
Click here to open it.`, ms);
    const el = n.noticeEl;
    el?.addEventListener("click", () => {
      void (async () => {
        const lines = (await this.app.vault.read(file)).split("\n");
        const at = findLine ? lines.lastIndexOf(findLine) : -1;
        await this.openAt(file, at >= 0 ? at : lines.length - 1);
      })();
    });
  }
  // ---------- file history: every new file is listed, and notes get a created date ----------
  async onCreated(file) {
    if (!this.file(file.path)) return;
    const skip = [F.now, F.history, F.inbox];
    if (skip.includes(file.path) || file.path.startsWith(F.templates + "/") || file.path.startsWith(".")) return;
    const now = /* @__PURE__ */ new Date();
    let type = file.extension === "md" ? "note" : file.extension;
    if (file.extension === "md") {
      await this.app.fileManager.processFrontMatter(file, (m) => {
        if (!m.created) m.created = `${ymd(now)} ${hhmm(now)}`;
        if (!m.type) m.type = "note";
        type = String(m.type);
      });
    }
    const name = file.extension === "md" ? file.basename : file.name;
    const link = `[[${name}]]`;
    const folder = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "vault root";
    const line = `- ${ymd(now)} ${hhmm(now)} \xB7 ${link} \xB7 ${folder} \xB7 ${type}`;
    const hist = this.file(F.history) ?? await this.createNote(F.history, "# File History\n\n## Log\n");
    await this.edit(hist, (c) => {
      if (c.includes(`\xB7 ${link} \xB7`)) return c;
      const i = c.indexOf("## Log");
      if (i === -1) return c.replace(/\s+$/, "") + `

## Log
${line}
`;
      const lineEnd = c.indexOf("\n", i);
      const at = lineEnd === -1 ? c.length : lineEnd + 1;
      return c.slice(0, at) + line + "\n" + c.slice(at);
    });
  }
  // ---------- menu ----------
  menuItems() {
    const r = this.running;
    const p = this.paused;
    const item = (key, id, group, label, run, hint) => ({ key, id, group, label, hint, run: () => void run() });
    const DAY = "Every day";
    const MORE = "Sometimes";
    return [
      item("s", "toggle-timer", DAY, r ? "\u23F9 Stop" : `\u23F1 ${TASK_TIMER}`, () => this.toggle(), r ? r.label || r.title : "start, stop or log time \xB7 Ctrl+Shift+K"),
      item("j", "jot", DAY, `\u270F\uFE0F ${QUICK_LOG}`, () => this.jot(), "log an action, e.g. 3:00 ate lunch \xB7 Ctrl+Shift+J"),
      item("c", "pause-timer", DAY, r ? "\u23F8 Pause" : p ? "\u25B6 Continue" : "\u23F8 Pause", () => this.pauseOrContinue(), r ? "for a break" : p ? p.title : "nothing is running"),
      item("i", "interrupted", DAY, "\u26A1 Something came up", () => this.interrupted(), "call, message, a person"),
      item("t", "new-task", DAY, "\u2795 New task", () => this.newTask(), r ? "add it, or switch to it" : "start it, or add it"),
      item("d", "finish-task", DAY, "\u2705 Task done", () => this.finishTask()),
      item("a", "all-tasks", DAY, "\u{1F4CB} See all tasks", () => this.openPath(F.allTasks), "by date and priority"),
      item("e", "step-done", MORE, "Next step", () => this.stepDone(), "gives each step its own time"),
      item("b", "back", MORE, "Go back to my task", () => this.goBack(), r?.back ? r.back.title : "after something came up"),
      item("r", "resume-task", MORE, "Open an old task", () => this.resumeTask(), "and start it"),
      item("q", "date-priority", MORE, "Date & priority", () => this.setDatePriority()),
      item("z", "undo-last-log", MORE, "Undo last log", () => this.undoLast()),
      item("m", "start-meeting", MORE, "Meeting", () => this.startMeeting()),
      item("v", "capture-clipboard", MORE, "Save copied text", () => this.captureClipboard()),
      item("p", "process-inbox", MORE, `Clear the Inbox${this.inboxCount ? ` (${this.inboxCount})` : ""}`, () => this.processInbox()),
      item("u", "copy-status", MORE, "Copy today's status", () => this.copyStatus()),
      item("w", "weekly-report", MORE, "This week's report", () => this.weeklyReport()),
      item("o", "open-today", MORE, "Today's note", () => this.openToday()),
      item("h", "open-home", MORE, "Home (scoreboard)", () => this.openPath(F.home)),
      item("n", "new-project", MORE, "New project", () => this.newProject()),
      item("f", "file-history", MORE, "File history", () => this.openPath(F.history)),
      item("k", "check-hotkeys", MORE, "Check hotkeys", () => this.checkHotkeys(false)),
      item("x", "remove-samples", MORE, "Remove samples", () => this.askRemoveSamples())
    ];
  }
  async openMenu() {
    const r = this.running;
    const inbox = this.inboxCount ? ` \xB7 \u{1F4E5} ${this.inboxCount} in Inbox` : "";
    const paused = this.paused ? ` \xB7 \u23F8 ${this.paused.title} paused` : "";
    const status = r ? `\u25B6 ${r.title} \xB7 ${fmtDur(Math.max(0, Math.round((Date.now() - r.start) / 6e4)))}${paused}${inbox}` : `Nothing is being timed \xB7 today ${fmtDur(this.todayTotal)}${paused}${inbox}`;
    new MenuModal(this.app, status, this.menuItems(), this.manifest.version).open();
  }
  /** Reports any other command that uses the same key as Start/stop or Note the time. Uses Obsidian internals, so it fails softly. */
  checkHotkeys(quietIfOk) {
    try {
      const app = this.app;
      const get = (id) => app.hotkeyManager.getHotkeys(id) ?? app.hotkeyManager.getDefaultHotkeys(id) ?? [];
      const norm = (hk) => hk.modifiers.map((m) => m === "Mod" ? import_obsidian2.Platform.isMacOS ? "Meta" : "Ctrl" : m).sort().join("+") + "+" + String(hk.key).toLowerCase();
      const ours = [
        [`${this.manifest.id}:start-stop-log`, TASK_TIMER],
        [`${this.manifest.id}:jot`, QUICK_LOG],
        [`${this.manifest.id}:open-menu`, MENU_NAME]
      ];
      const problems = [];
      for (const [mine, label] of ours) {
        const myKeys = get(mine).map(norm);
        if (myKeys.length === 0) {
          problems.push(`"${label}" has no key. Set one in Settings \u2192 Hotkeys \u2192 search "${label}".`);
          continue;
        }
        const clashes = [];
        for (const [id, cmd] of Object.entries(app.commands.commands)) {
          if (id !== mine && get(id).some((hk) => myKeys.includes(norm(hk)))) clashes.push(cmd.name);
        }
        if (clashes.length) problems.push(`\u26A0 The "${label}" key is also used by: ${clashes.join(", ")}.`);
      }
      if (problems.length) {
        new import_obsidian2.Notice(`${problems.join("\n")}
Change it in Settings \u2192 Hotkeys.`, 2e4);
      } else if (!quietIfOk) {
        new import_obsidian2.Notice("\u2714 No conflict: Ctrl+Shift+K, Ctrl+Shift+J and Ctrl+Shift+M are used by nothing else in this vault.", 8e3);
      }
    } catch {
      if (!quietIfOk) new import_obsidian2.Notice('Could not check automatically. Open Settings \u2192 Hotkeys, search "Work OS": Obsidian marks a clashing key in red.', 12e3);
    }
  }
  // ---------- helpers ----------
  async save() {
    await this.saveData(this.store);
  }
  today() {
    return ymd(/* @__PURE__ */ new Date());
  }
  file(path) {
    const f = this.app.vault.getAbstractFileByPath(path);
    return f instanceof import_obsidian2.TFile ? f : null;
  }
  async ensureFolder(path) {
    let cur = "";
    for (const part of path.split("/").filter(Boolean)) {
      cur = cur ? `${cur}/${part}` : part;
      if (!this.app.vault.getAbstractFileByPath(cur)) {
        try {
          await this.app.vault.createFolder(cur);
        } catch {
        }
      }
    }
  }
  async createNote(path, content) {
    const existing = this.file(path);
    if (existing) return existing;
    await this.ensureFolder(path.split("/").slice(0, -1).join("/"));
    return this.app.vault.create(path, content);
  }
  /** Every write goes through here so cached numbers never go stale. */
  async edit(file, fn) {
    await this.app.vault.process(file, fn);
    this.dayCache.delete(file.path);
  }
  /** A template from the templates folder; the daily one may be set on its own. Falls back to a built-in one. */
  async tpl(name) {
    const own = name === "Daily" ? this.store.settings.dailyTemplate.trim() : "";
    const names = [fileSlug(name), name, LEGACY_TEMPLATE[name]].filter((n) => !!n);
    const paths = own ? [own.endsWith(".md") ? own : `${own}.md`] : names.map((n) => inFolder(F.templates, `${n}.md`));
    const f = paths.map((p) => this.file((0, import_obsidian2.normalizePath)(p))).find((x) => x !== null);
    return f ? this.app.vault.read(f) : FALLBACK[name] ?? "";
  }
  async openFile(file) {
    await this.app.workspace.getLeaf(false).openFile(file);
  }
  /** The notes the add-on needs, made from built-in starters when they are missing (for example in a new vault). */
  starterFor(path) {
    if (path === F.home) return STARTER.home;
    if (path === F.allTasks) return STARTER.allTasks;
    if (path === F.tasksFile) return STARTER.tasksFile;
    return null;
  }
  async openPath(path) {
    const starter = this.starterFor(path);
    const f = this.file(path) ?? (starter !== null ? await this.createNote(path, starter) : null);
    if (f) await this.openFile(f);
    else new import_obsidian2.Notice(`Could not find ${path}`);
  }
  /** Settings changed: rebuild the paths and everything drawn from them, once typing pauses. */
  scheduleApply() {
    if (this.applyTimer !== null) window.clearTimeout(this.applyTimer);
    this.applyTimer = window.setTimeout(() => {
      this.applyTimer = null;
      applyFolders(this.store.settings.folders);
      this.dayCache.clear();
      void (async () => {
        await this.loadRunning();
        await this.refreshInbox();
        await this.refreshAll();
        await this.paintTaskLists();
      })();
    }, 600);
  }
  /** For the settings: where today's note is, with the current folder and name format. */
  todayPathPreview() {
    const s = this.store.settings;
    return inFolder(cleanFolder(s.folders.daily), `${(0, import_obsidian2.moment)().format(s.dailyFormat || "YYYY-MM-DD")}.md`);
  }
  /**
   * Reads the daily-note folder, name format and template from Periodic Notes or Obsidian's Daily notes, and the
   * templates folder from Obsidian's Templates. Returns what was found, or "" if nothing.
   */
  async detectFromVault() {
    const adapter = this.app.vault.adapter;
    const dir = this.app.vault.configDir;
    const readJson = async (path) => {
      try {
        if (!await adapter.exists(path)) return null;
        const v = JSON.parse(await adapter.read(path));
        return v && typeof v === "object" ? v : null;
      } catch {
        return null;
      }
    };
    const str = (o, k) => {
      const v = o && typeof o === "object" ? o[k] : void 0;
      return typeof v === "string" ? v : "";
    };
    const periodic = await readJson(`${dir}/plugins/periodic-notes/data.json`);
    const sets = periodic?.calendarSets;
    const fromSet = Array.isArray(sets) && sets.length ? sets[0].day : void 0;
    const day = periodic?.daily ?? fromSet ?? await readJson(`${dir}/daily-notes.json`);
    const week = periodic?.weekly;
    const templates = await readJson(`${dir}/templates.json`);
    const s = this.store.settings;
    const found = [];
    if (day) {
      const folder = str(day, "folder");
      const format = str(day, "format");
      const template = str(day, "template") || str(day, "templatePath");
      if (folder) found.push(`daily folder "${s.folders.daily = cleanFolder(folder)}"`);
      if (format) found.push(`name ${s.dailyFormat = format}`);
      if (template) found.push(`template "${s.dailyTemplate = template.replace(/\.md$/, "")}"`);
    }
    const weekFolder = str(week, "folder");
    if (weekFolder) found.push(`weekly folder "${s.folders.weekly = cleanFolder(weekFolder)}"`);
    const tplFolder = str(templates, "folder");
    if (tplFolder) found.push(`templates "${s.folders.templates = cleanFolder(tplFolder)}"`);
    await this.save();
    this.scheduleApply();
    return found.join(", ");
  }
  /** Makes the folders and the few notes Work OS needs, without touching anything that already exists. */
  async setUpVault() {
    const f = this.store.settings.folders;
    for (const folder of [f.daily, f.tasks, f.projects, f.templates, f.inbox, f.system, F.looseTasks]) if (folder) await this.ensureFolder(folder);
    for (const path of [F.home, F.allTasks, F.tasksFile]) if (!this.file(path)) await this.createNote(path, this.starterFor(path) ?? "");
    await this.inboxFile();
    await this.ensureDaily(this.today());
    await this.refreshInbox();
    await this.refreshAll();
    new import_obsidian2.Notice("\u2714 Work OS is set up in this vault. Press Ctrl+Shift+K to start.", 8e3);
  }
  async openToday() {
    await this.openFile(await this.ensureDaily(this.today()));
  }
  /**
   * The date (YYYY-MM-DD) of a daily note, or null if the path is not one. A daily note sits in the daily folder and is
   * named with the daily date format (which may include subfolders, e.g. YYYY/MM/YYYY-MM-DD). A note named like
   * 2026-11-19 in a subfolder of the daily folder (or the old 01 Daily folder) also counts.
   */
  dailyDate(path) {
    if (!path.endsWith(".md")) return null;
    const inDaily = !F.daily || path.startsWith(F.daily + "/");
    if (!inDaily && !path.startsWith(LEGACY_DAILY + "/")) return null;
    if (inDaily) {
      const rel = (F.daily ? path.slice(F.daily.length + 1) : path).replace(/\.md$/, "");
      const m = (0, import_obsidian2.moment)(rel, this.store.settings.dailyFormat, true);
      if (m.isValid()) return m.format("YYYY-MM-DD");
    }
    const base = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, "");
    return DATE_NAME.test(base) ? base : null;
  }
  /** The heading logs are written under (from the settings). */
  logH() {
    return asHeading(this.store.settings.logHeading, TIME_LOG);
  }
  /** Headings logs are read from: the chosen one, plus the old default so earlier logs keep counting. */
  logHeadings() {
    const h2 = this.logH();
    return h2 === DEFAULT_LOG_HEADING ? [h2] : [h2, DEFAULT_LOG_HEADING];
  }
  notesH() {
    return asHeading(this.store.settings.notesHeading, JOTS);
  }
  isDaily(path) {
    return this.dailyDate(path) !== null;
  }
  fm(file) {
    return this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
  }
  projectOf(file) {
    const prefix = F.projects + "/";
    if (file.path.startsWith(prefix)) {
      const parts = file.path.slice(prefix.length).split("/");
      if (parts.length >= 2) return parts[0];
    }
    const raw = this.fm(file).project;
    const p = typeof raw === "string" ? raw.replace(/[[\]]/g, "").trim() : "";
    return p && p !== NONE ? p : null;
  }
  projects() {
    const folder = this.app.vault.getAbstractFileByPath(F.projects);
    if (!(folder instanceof import_obsidian2.TFolder)) return [];
    return folder.children.filter((c) => c instanceof import_obsidian2.TFolder).map((c) => c.name).sort();
  }
  pickProject(placeholder, extra, cb) {
    new PickModal(this.app, [...extra, ...this.projects()], (x) => x, placeholder, cb).open();
  }
  /** Where the daily note for a date belongs: the daily folder + the date in the daily format (01 Journal/2026-11-19.md). */
  dailyPath(date) {
    const name = (0, import_obsidian2.moment)(date, "YYYY-MM-DD").format(this.store.settings.dailyFormat || "YYYY-MM-DD");
    return inFolder(F.daily, `${name}.md`);
  }
  /** The day's note wherever it is (an older one may sit in another subfolder), else a new one from the template. */
  async ensureDaily(date) {
    const path = this.dailyPath(date);
    const found = this.file(path) ?? this.app.vault.getMarkdownFiles().find((f) => this.dailyDate(f.path) === date);
    const title = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, "");
    return found ?? this.createNote(path, fill(await this.tpl("Daily"), { date, title }));
  }
  /** Journal notes not where the settings say: daily notes in other subfolders or in 01 Daily, and old review notes. */
  nestedDailies() {
    return this.app.vault.getMarkdownFiles().filter((f) => {
      const d = this.dailyDate(f.path);
      return d !== null && f.path !== this.dailyPath(d) || LEGACY_REVIEWS.some((folder) => f.path.startsWith(folder + "/"));
    });
  }
  /** Moves every journal note into 01 Journal and removes the folders left empty. Links keep working. */
  async flattenDailies() {
    let moved = 0;
    const skipped = [];
    for (const f of this.nestedDailies()) {
      const d = this.dailyDate(f.path);
      const target = d ? this.dailyPath(d) : inFolder(F.daily, f.name);
      await this.ensureFolder(target.split("/").slice(0, -1).join("/"));
      if (this.file(target)) {
        skipped.push(f.basename);
        continue;
      }
      await this.app.fileManager.renameFile(f, target);
      this.dayCache.delete(f.path);
      moved++;
    }
    const removeEmpty = async (path, keep) => {
      const folder = this.app.vault.getAbstractFileByPath(path);
      if (!(folder instanceof import_obsidian2.TFolder)) return;
      for (const c of [...folder.children]) if (c instanceof import_obsidian2.TFolder) await removeEmpty(c.path, false);
      const after = this.app.vault.getAbstractFileByPath(path);
      if (keep || !(after instanceof import_obsidian2.TFolder)) return;
      if (after.children.every((c) => c instanceof import_obsidian2.TFile && c.name === ".gitkeep")) await this.app.vault.delete(after, true);
    };
    await removeEmpty(F.daily, true);
    await removeEmpty(LEGACY_DAILY, false);
    for (const folder of LEGACY_REVIEWS) await removeEmpty(folder, false);
    await this.refreshAll();
    new import_obsidian2.Notice(`Moved ${moved} journal note${moved === 1 ? "" : "s"} into ${F.daily}.${skipped.length ? `
Left in place (a note with the same date already exists): ${skipped.join(", ")}` : ""}`, 1e4);
    return moved;
  }
  // ---------- numbers: always rebuilt from the notes ----------
  async loadDays() {
    const projects = new Set(this.projects());
    const files = this.app.vault.getMarkdownFiles();
    const days = {};
    for (const f of files) {
      if (!this.isDaily(f.path)) continue;
      if (this.fm(f).sample === true) continue;
      let d = this.dayCache.get(f.path);
      if (!d) {
        d = parseDaily(await this.app.vault.cachedRead(f), projects, this.logHeadings());
        this.dayCache.set(f.path, d);
      }
      const date = this.dailyDate(f.path);
      if (date) days[date] = { ...d, done: [] };
    }
    for (const f of files) {
      if (f.path.startsWith(F.templates + "/")) continue;
      const fm = this.fm(f);
      if (fm.type !== "task" || fm.status !== "done" || !fm.done || fm.sample === true) continue;
      const date = String(fm.done).slice(0, 10);
      (days[date] ?? (days[date] = emptyDay())).done.push(f.basename);
    }
    return days;
  }
  async score(days) {
    const s = this.store.settings;
    return scoreData(days ?? await this.loadDays(), this.today(), s.dailyGoalMins, s.skipWeekends, this.inboxCount);
  }
  async paint(el, days) {
    try {
      renderScore(el, await this.score(days));
      const r = this.running;
      const shown = r ?? this.paused;
      if (shown) {
        const box = el.ownerDocument.createElement("div");
        box.className = "wos-now";
        const add = (cls, text) => {
          const s = el.ownerDocument.createElement("span");
          s.className = cls;
          s.textContent = text;
          box.appendChild(s);
        };
        add("wos-now-task", `${r ? "\u25B6 Now" : "\u23F8 Paused"}: ${shown.label || shown.title}`);
        if (shown.label && !this.isDaily(shown.path)) add("wos-now-what", shown.title);
        add("wos-now-sub", `since ${hhmm(new Date(shown.start))}${r?.target ? ` \xB7 focus ${fmtDur(r.target)}` : ""}`);
        el.prepend(box);
      }
    } catch (e) {
      console.error("Work OS Logger: scoreboard", e);
      el.textContent = "Work OS scoreboard could not be drawn. See the developer console.";
    }
  }
  /** Recomputes today's total, the status bar and every scoreboard that is on screen. */
  async refreshAll() {
    const days = await this.loadDays();
    this.todayTotal = days[this.today()]?.total ?? 0;
    this.renderStatus();
    for (const el of Array.from(this.boards)) {
      if (!el.isConnected) this.boards.delete(el);
      else await this.paint(el, days);
    }
    return days;
  }
  renderStatus() {
    if (!this.statusEl) return;
    const r = this.running;
    const inbox = this.inboxCount > 0 ? ` \xB7 \u{1F4E5} ${this.inboxCount}` : "";
    const p = this.paused;
    if (r) {
      const mins = Math.max(0, Math.floor((Date.now() - r.start) / 6e4));
      const where = this.isDaily(r.path) ? "" : ` \xB7 ${r.title}`;
      const time = r.target ? `${mins}/${r.target} min` : fmtDur(mins);
      this.statusEl.setText(`\u25B6 ${r.label || r.title}${r.label ? where : ""} \xB7 ${time}${p ? " \xB7 \u23F8" : ""}${inbox}`);
      this.statusEl.setAttribute("aria-label", "Open the Log screen");
      if (r.target && mins >= r.target && this.goalShown !== r.start) {
        this.goalShown = r.start;
        new import_obsidian2.Notice(`\u{1F3AF} ${r.target} minutes of focus on "${r.label || r.title}". Well done!
Stop now (S) to save it, or keep going.`, 15e3);
      }
    } else if (p) {
      this.statusEl.setText(`\u23F8 ${p.title} paused \xB7 Today ${fmtDur(this.todayTotal)}${inbox}`);
    } else if (this.pin) {
      this.statusEl.setText(`\u{1F4CC} ${this.pin.title} \xB7 \u23F1 Today ${fmtDur(this.todayTotal)}${inbox}`);
    } else {
      this.statusEl.setText(`\u23F1 Today ${fmtDur(this.todayTotal)}${inbox}`);
    }
  }
  // ---------- the running timer lives in a note, so it follows you between devices ----------
  async loadRunning() {
    const f = this.file(F.now);
    const content = f ? await this.app.vault.read(f) : "";
    this.running = parseNow(content);
    this.paused = parsePaused(content);
    this.pin = parsePin(content);
  }
  /** Writes the running timer; the paused one and the pin are kept unless new values are given. */
  async setRunning(t, paused = this.paused, pin = this.pin, lines = "sync") {
    const prev = this.running;
    this.running = t;
    this.paused = paused;
    this.pin = pin;
    this.renderStatus();
    const text = buildNow(t, paused, pin);
    const f = this.file(F.now);
    if (f) await this.app.vault.process(f, () => text);
    else await this.createNote(F.now, text);
    if (lines === "sync") await this.syncRunningLines(prev, t);
    this.scheduleRefresh();
    this.app.workspace.trigger(TIMER_EVENT);
  }
  // ---------- the running line: a session is in the note from the moment it starts ----------
  /** Where a running timer's line goes and what it says. Same places and wording as the finished line will have. */
  runningLines(t) {
    const start = new Date(t.start);
    const date = ymd(start);
    const file = this.file(t.path);
    const timedDaily = this.isDaily(t.path);
    const k = kindOf(t.activity ?? (t.kind === "meeting" ? "meeting" : "work"));
    const title = timedDaily ? k.id === "interrupt" ? "Interruption" : "General work" : file ? file.basename : t.title;
    const project = file && !timedDaily ? this.projectOf(file) : null;
    const what = t.label ?? "";
    const isTask = !!file && !timedDaily;
    const logTo = this.store.settings.logTo;
    const links = timedDaily ? title : `[[${title}]]${project && project !== title ? ` \xB7 [[${project}]]` : ""}`;
    const since = `${hhmm(start)}-\u2026`;
    const goal = t.target ? ` \xB7 focus ${fmtDur(t.target)}` : "";
    const detail = withIntent(what, t.intent);
    return {
      task: isTask && logTo !== "daily" ? file : null,
      taskLine: `- ${date} ${since} \u23F3 ${k.emoji}${detail ? " " + detail : ""} \xB7 running${goal} ${RUN_MARK}`,
      date,
      dailyLine: `- ${since} \u23F3 ${k.emoji} ${links}${detail ? " \u2014 " + detail : ""} \xB7 running${goal} ${RUN_MARK}`,
      toDaily: !isTask || logTo !== "task"
    };
  }
  /** Writes only when the text really changes, so sync tools and open editors are not disturbed for nothing. */
  async editIfChanged(file, fn) {
    const before = await this.app.vault.read(file);
    if (fn(before) !== before) await this.edit(file, fn);
  }
  /** Puts the running line into the task note and/or today's note (as "Log to" says), or updates it in place. */
  async writeRunningLines(t) {
    const l = this.runningLines(t);
    const top = this.store.settings.newestFirst;
    const own = this.isDaily(t.path) ? null : this.file(t.path);
    if (l.task) await this.editIfChanged(l.task, (c) => upsertRunningLine(c, this.logH(), l.taskLine, top));
    else if (own) await this.editIfChanged(own, removeRunningLines);
    const daily = l.toDaily ? await this.ensureDaily(l.date) : this.file(this.dailyPath(l.date));
    if (daily) await this.editIfChanged(daily, (c) => l.toDaily ? upsertRunningLine(c, this.logH(), l.dailyLine, top) : removeRunningLines(c));
  }
  /** Removes a timer's running line from its note and its day's note. */
  async clearRunningLines(t) {
    for (const path of /* @__PURE__ */ new Set([t.path, this.dailyPath(ymd(new Date(t.start)))])) {
      const f = this.file(path);
      if (f) await this.editIfChanged(f, removeRunningLines);
    }
  }
  /** Never lets a note-writing problem stop the timer itself. */
  async safeLines(what, run) {
    try {
      await run();
    } catch (e) {
      console.error(`Work OS Logger: running line (${what})`, e);
    }
  }
  // ---------- focus: check-ins at a set interval, a reward for holding focus, and a "Working on" banner ----------
  focusWhat(r) {
    return r.label ? this.isDaily(r.path) ? r.label : `${r.label} \xB7 ${r.title}` : this.isDaily(r.path) ? "General work" : r.title;
  }
  /** Every second: keeps the banner's clock live and opens a check-in when one is due. */
  focusTick() {
    const r = this.running;
    this.renderBanner(r);
    if (!r) {
      this.nextCheck = null;
      return;
    }
    const every = this.store.settings.checkInMins;
    if (every <= 0 || r.activity === "interrupt" || r.kind === "meeting") return;
    if (!this.nextCheck || this.nextCheck.start !== r.start) this.nextCheck = { start: r.start, at: r.start + every * 6e4 };
    if (Date.now() < this.nextCheck.at || this.checkOpen) return;
    this.askFocus(r);
  }
  askFocus(r) {
    if (this.checkOpen) return;
    this.checkOpen = true;
    this.nextCheck = { start: r.start, at: Date.now() + Math.max(1, this.store.settings.checkInMins) * 6e4 };
    const what = this.focusWhat(r);
    if (!document.hasFocus() && typeof Notification === "function") {
      new Notification("Focus check-in", { body: `Still on: ${what}?${r.intent ? `
\u{1F3AF} ${r.intent}` : ""}`, silent: false });
    }
    const mins = Math.max(0, Math.round((Date.now() - r.start) / 6e4));
    new FocusCheckModal(this.app, what, mins, (a) => {
      this.checkOpen = false;
      void this.recordFocus(a, r.intent ? `${what} (\u{1F3AF} ${r.intent})` : what);
    }, r.intent ?? "").open();
  }
  async recordFocus(answer, what) {
    if (answer !== "skip") {
      this.store.focus = tallyFocus(this.store.focus, this.today(), answer);
      await this.save();
    }
    const t = this.store.focus ?? tallyFocus(null, this.today(), "skip");
    new import_obsidian2.Notice(focusMessage(t, answer, what), answer === "held" ? 6e3 : 8e3);
    if (answer === "park") this.captureInbox();
    this.renderStatus();
  }
  pickCheckIn() {
    const label = (m) => (m === 0 ? "Off: no check-ins" : `Every ${m} minutes`) + (m === this.store.settings.checkInMins ? "  \u2713" : "");
    new PickModal(this.app, [...CHECK_IN_CHOICES], label, "Remind me to check my focus\u2026", (m) => {
      void (async () => {
        this.store.settings.checkInMins = m;
        const r = this.running;
        this.nextCheck = r && m > 0 ? { start: r.start, at: Date.now() + m * 6e4 } : null;
        await this.save();
        new import_obsidian2.Notice(m === 0 ? "Focus check-ins are off." : `\u{1F3AF} I'll ask every ${m} minutes while a timer runs.`);
      })();
    }).open();
  }
  /** The pill that says what you are on, how long, and when the next check-in comes. */
  renderBanner(r) {
    const show = !!r && this.store.settings.focusBanner && this.bannerHiddenFor !== r.start;
    if (!show || !r) {
      this.bannerEl?.remove();
      this.bannerEl = null;
      return;
    }
    if (!this.bannerEl) {
      const el2 = document.body.createDiv({ cls: "wos-focus-banner", attr: { role: "region", "aria-label": "Current focus" } });
      el2.createSpan({ cls: "wos-fb-dot", attr: { "aria-hidden": "true" } });
      const main = el2.createEl("button", { cls: "wos-fb-main", attr: { "aria-label": "Open the Log screen" } });
      main.createSpan({ cls: "wos-fb-kicker", text: "Working on" });
      main.createSpan({ cls: "wos-fb-what" });
      main.createSpan({ cls: "wos-fb-intent" });
      main.addEventListener("click", () => this.openQuickLog());
      el2.createSpan({ cls: "wos-fb-time" });
      el2.createSpan({ cls: "wos-fb-next" });
      const check = el2.createEl("button", { cls: "wos-fb-btn", text: "\u{1F3AF}", attr: { "aria-label": "Check in now", title: "Check in now" } });
      check.addEventListener("click", () => this.running && this.askFocus(this.running));
      const stop = el2.createEl("button", { cls: "wos-fb-btn", text: "\u25A0", attr: { "aria-label": "Stop the timer", title: "Stop" } });
      stop.addEventListener("click", () => void this.requestStop(false));
      const hide = el2.createEl("button", { cls: "wos-fb-btn", text: "\xD7", attr: { "aria-label": "Hide this banner until the next timer", title: "Hide" } });
      hide.addEventListener("click", () => {
        this.bannerHiddenFor = this.running?.start ?? null;
        this.renderBanner(this.running);
      });
      this.bannerEl = el2;
    }
    const el = this.bannerEl;
    const set = (sel, text) => {
      const x = el.querySelector(sel);
      if (x && x.textContent !== text) x.textContent = text;
    };
    const elapsed = Date.now() - r.start;
    set(".wos-fb-what", this.focusWhat(r));
    set(".wos-fb-intent", r.intent ? `\u{1F3AF} ${r.intent}` : "");
    set(".wos-fb-time", r.target ? `${clock(elapsed)} / ${clock(r.target * 6e4)}` : clock(elapsed));
    const nc = this.nextCheck && this.nextCheck.start === r.start ? this.nextCheck.at - Date.now() : null;
    const run = this.store.focus?.run ?? 0;
    set(".wos-fb-next", nc !== null && nc > 0 ? `check-in ${Math.ceil(nc / 6e4)}m${run > 0 ? ` \xB7 \u{1F3AF}\xD7${run}` : ""}` : run > 0 ? `\u{1F3AF}\xD7${run}` : "");
    el.toggleClass("is-over", !!r.target && elapsed >= r.target * 6e4);
  }
  async syncRunningLines(prev, t) {
    await this.safeLines("sync", async () => {
      if (!t) {
        if (prev) await this.clearRunningLines(prev);
        return;
      }
      if (prev && timerKey(prev) === timerKey(t)) return;
      if (prev && (prev.start !== t.start || prev.path !== t.path)) await this.clearRunningLines(prev);
      await this.writeRunningLines(t);
    });
  }
  // ---------- inbox ----------
  async inboxFile() {
    return this.file(F.inbox) ?? this.createNote(F.inbox, await this.tpl("Inbox"));
  }
  /** Notes dropped into the Inbox folder (anything except the Inbox list itself). */
  looseNotes() {
    const folder = this.app.vault.getAbstractFileByPath(F.inboxFolder);
    if (!(folder instanceof import_obsidian2.TFolder)) return [];
    return folder.children.filter((c) => c instanceof import_obsidian2.TFile && c.extension === "md" && c.path !== F.inbox);
  }
  async refreshInbox() {
    const f = this.file(F.inbox);
    this.inboxCount = (f ? inboxItems(await this.app.vault.read(f)).length : 0) + this.looseNotes().length;
    this.renderStatus();
  }
  captureInbox() {
    new PromptModal(this.app, "Capture to Inbox (your timer keeps running)", (v) => void this.addToInbox(v)).open();
  }
  async addToInbox(text) {
    const clean = oneLine(text);
    if (!clean) return;
    const now = /* @__PURE__ */ new Date();
    const line = `- ${clean} (${ymd(now).slice(5)} ${hhmm(now)})`;
    await this.edit(await this.inboxFile(), (c) => insertUnderHeading(c, INBOX_ITEMS, line));
    await this.refreshInbox();
    await this.refreshAll();
    new import_obsidian2.Notice(`\u{1F4E5} Saved to Inbox (${this.inboxCount} waiting). Back to work.`);
  }
  async processInbox() {
    const f = await this.inboxFile();
    const entries = [
      ...inboxItems(await this.app.vault.read(f)).map((it) => ({ label: it.text, raw: it.raw, text: it.text })),
      ...this.looseNotes().map((n) => ({ label: `\u{1F4C4} Note: ${n.basename}`, note: n }))
    ];
    if (entries.length === 0) {
      new import_obsidian2.Notice("\u{1F4ED} Inbox is empty.");
      return;
    }
    const lineActions = ["Do it now (task + timer)", "Task for later", "Small to-do (Tasks list)", "Save to a project's Info & Messages", "Delete (not needed)"];
    const noteActions = ["Open it", "Move into a project folder", "Move to Archive", "Delete (not needed)"];
    new PickModal(this.app, entries, (e) => e.label, `${entries.length} in Inbox: pick one to decide`, (entry) => {
      const note = entry.note;
      if (note) {
        new PickModal(this.app, noteActions, (x) => x, note.basename, (action) => void this.resolveInboxNote(note, noteActions.indexOf(action))).open();
      } else {
        new PickModal(this.app, lineActions, (x) => x, stripStamp(entry.text ?? ""), (action) => {
          void this.resolveInbox(entry.raw ?? "", entry.text ?? "", lineActions.indexOf(action));
        }).open();
      }
    }).open();
  }
  /** A whole note sitting in the Inbox folder. action: 0 open, 1 move to project, 2 archive, 3 delete */
  async resolveInboxNote(note, action, project) {
    if (action === 0) {
      await this.openFile(note);
      return;
    }
    if (action === 1 && project === void 0) {
      this.pickProject("Move into which project?", [], (p) => void this.resolveInboxNote(note, action, p));
      return;
    }
    if (action === 3) {
      await this.app.vault.trash(note, false);
    } else {
      const folder = action === 1 ? `${pre(F.projects)}${project}` : F.archive;
      await this.ensureFolder(folder);
      const target = this.file(`${folder}/${note.name}`) ? `${folder}/${note.basename}_from_Inbox.md` : `${folder}/${note.name}`;
      await this.app.fileManager.renameFile(note, target);
    }
    await this.refreshInbox();
    await this.refreshAll();
    if (this.inboxCount === 0) new import_obsidian2.Notice("\u{1F4ED} Inbox zero! Nothing left waiting.", 6e3);
    else await this.processInbox();
  }
  /** action: 0 do now, 1 task later, 2 small to-do, 3 project info, 4 delete */
  async resolveInbox(raw, text, action, project) {
    const clean = stripStamp(text);
    const name = safeName(clean).slice(0, 80).trim();
    const needsProject = action === 0 || action === 1 || action === 3;
    if (needsProject && project === void 0) {
      this.pickProject("Which project?", action === 3 ? [] : [NONE], (p) => void this.resolveInbox(raw, text, action, p === NONE ? null : p));
      return;
    }
    if (action === 0 || action === 1) {
      await this.createTask(name, project ?? null, { start: action === 0, open: action === 0, asked: clean, ask: action === 0 });
    } else if (action === 2) {
      const list = this.file(F.tasksFile);
      if (list) await this.edit(list, (c) => insertUnderHeading(c, "## Next (this week)", `- [ ] ${clean}`));
    } else if (action === 3 && project) {
      await this.appendInfo(project, clean, true);
    }
    await this.edit(await this.inboxFile(), (c) => removeExactLine(c, raw));
    await this.refreshInbox();
    await this.refreshAll();
    if (this.inboxCount === 0) new import_obsidian2.Notice("\u{1F4ED} Inbox zero! Nothing left waiting.", 6e3);
    else if (action !== 0) await this.processInbox();
  }
  // ---------- sample data ----------
  askRemoveSamples() {
    const yes = "Yes, remove all sample notes";
    new PickModal(this.app, [yes, "Cancel"], (x) => x, "Remove the sample project, tasks, days and meeting?", (pick2) => {
      if (pick2 === yes) void this.removeSamples();
    }).open();
  }
  /** Samples are notes with the property `sample: true`, plus list lines marked "(sample)". They go to the vault's trash. */
  async removeSamples() {
    const timed = this.running ? this.file(this.running.path) : null;
    if (timed && this.fm(timed).sample === true) await this.setRunning(null);
    const parked = this.paused ? this.file(this.paused.path) : null;
    if (parked && this.fm(parked).sample === true) await this.setRunning(this.running, null);
    const samples = this.app.vault.getMarkdownFiles().filter((f) => !f.path.startsWith(F.templates + "/") && this.fm(f).sample === true);
    const folders = /* @__PURE__ */ new Set();
    for (const f of samples) {
      const m = new RegExp(`^${escapeRe(F.projects)}/([^/]+)/\\1\\.md$`).exec(f.path);
      if (m) folders.add(`${pre(F.projects)}${m[1]}`);
    }
    for (const f of samples) {
      if (this.file(f.path)) await this.app.vault.trash(f, false);
      this.dayCache.delete(f.path);
    }
    for (const path of folders) {
      const folder = this.app.vault.getAbstractFileByPath(path);
      if (folder) await this.app.vault.trash(folder, false);
    }
    const names = new Set(samples.map((f) => f.basename));
    const isSampleLine = (l) => l.includes(SAMPLE_MARK) || Array.from(l.matchAll(/\[\[([^\]|]+)/g)).some((x) => names.has(x[1]));
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (f.path.startsWith(F.templates + "/")) continue;
      const text = await this.app.vault.read(f);
      if (!text.includes(SAMPLE_MARK) && !Array.from(names).some((n) => text.includes(`[[${n}`))) continue;
      await this.edit(f, (c) => {
        let inCode = false;
        return c.split("\n").filter((l) => {
          if (/^\s*(```|~~~)/.test(l)) inCode = !inCode;
          return inCode || !(/^\s*[-*|]/.test(l) && isSampleLine(l));
        }).join("\n");
      });
      if (this.isDaily(f.path)) await this.stampDaily(f);
    }
    await this.refreshInbox();
    await this.refreshAll();
    new import_obsidian2.Notice(`Removed ${samples.length} sample notes. They are in this vault's trash if you want them back.`, 8e3);
    return samples.length;
  }
  // ---------- timer ----------
  async toggle() {
    await this.loadRunning();
    if (this.running) return this.requestStop(false);
    const f = this.pinnedFile() ?? this.app.workspace.getActiveFile();
    if (this.paused && (!f || f.path === this.paused.path)) return this.continuePaused();
    this.beginTask(f);
  }
  /**
   * Every start goes through here: a small promise first (task, what you will do, how long), then the clock.
   * Saying what you will do before starting is what keeps you on it.
   */
  beginTask(file, opts = {}) {
    const task = file && !this.isDaily(file.path) && file.extension === "md" ? file : null;
    const state = this.sessionState(task, false);
    if (opts.text) state.text = opts.text;
    new SessionModal(
      this.app,
      state,
      (v) => void this.submitSession(v, false, opts.back ?? null),
      () => void this.openMenu(),
      (q) => this.taskSuggestions(q)
    ).open();
  }
  /**
   * Suggestions for the Task box. Empty box: the remembered task, open task notes, then recently opened notes.
   * Typing: every note in the vault whose name or folder matches, names starting with the text first.
   */
  taskSuggestions(query) {
    const usable = (f) => !!f && f.extension === "md" && !this.isDaily(f.path) && f.path !== F.now && !f.path.startsWith(F.templates + "/");
    const q = query.trim().toLowerCase();
    if (!q) {
      const seen = /* @__PURE__ */ new Set();
      const out = [];
      const add = (f) => {
        if (usable(f) && !seen.has(f.path)) {
          seen.add(f.path);
          out.push(f);
        }
      };
      add(this.pinnedFile());
      this.openTasks().forEach(add);
      for (const p of this.app.workspace.getLastOpenFiles()) add(this.file(p));
      return out.slice(0, 30);
    }
    const score = (f) => {
      const name = f.basename.toLowerCase();
      if (name.startsWith(q)) return 0;
      if (name.includes(q)) return 1;
      return f.path.toLowerCase().includes(q) ? 2 : 3;
    };
    return this.app.vault.getMarkdownFiles().filter((f) => usable(f) && score(f) < 3).sort((a, b) => score(a) - score(b) || a.basename.localeCompare(b.basename)).slice(0, 30);
  }
  /** What the Session screen shows, from memory only, so it opens at once. `editRunning` = edit and stop the running timer. */
  sessionState(task, editRunning) {
    const r = editRunning ? this.running : null;
    const at = r ? new Date(r.start) : /* @__PURE__ */ new Date();
    const picked = task ?? this.pinnedFile();
    return {
      running: r ? { title: r.label ? `${r.label} \xB7 ${this.isDaily(r.path) ? "today's note" : r.title}` : r.title, isTask: !this.isDaily(r.path) } : null,
      task: picked?.path ?? "",
      taskLabel: picked?.basename ?? "",
      writeTo: this.store.settings.logTo,
      focus: this.store.settings.focusMins,
      day: ymd(at),
      start: hhmm(at),
      text: r?.label ?? ""
    };
  }
  /**
   * The one place the Session screen lands.
   * Starting: no end time = the clock starts (from the start time, which may be earlier than now); with an end time = a
   * finished entry is saved at once. The picked task becomes the pinned one and every choice is remembered.
   * Timing: Stop saves with the (possibly corrected) start and end, after the ✅ 🟡 😵 tap; "keep going" only saves the changes.
   */
  async submitSession(v, editRunning, back) {
    const at = (time) => (/* @__PURE__ */ new Date(`${v.day}T${time}:00`)).getTime();
    const startMs = Math.min(at(v.start), Date.now());
    const endMs = v.end ? at(v.end) : null;
    this.store.settings.logTo = v.writeTo;
    if (!editRunning && endMs === null) this.store.settings.focusMins = v.focus;
    await this.save();
    await this.loadRunning();
    const r = this.running;
    if (editRunning) {
      if (!r) {
        new import_obsidian2.Notice("The timer was already stopped (maybe on your other device).");
        return;
      }
      const edited = { ...r, start: startMs, label: v.text };
      if (v.keepRunning) {
        await this.setRunning(edited);
        new import_obsidian2.Notice(`\u25B6 Still going: ${v.text}, since ${hhmm(new Date(startMs))}.`);
        return;
      }
      const end = endMs ?? Date.now();
      if (end - startMs < 6e4) {
        new import_obsidian2.Notice("Less than a minute, so nothing was saved. The timer is still running.");
        return;
      }
      this.askOutcome(edited, (mark) => {
        void (async () => {
          this.running = edited;
          await this.stopTimer({ at: end, mins: Math.round((end - startMs) / 6e4), mark });
          this.offerBack(r);
        })();
      });
      return;
    }
    const task = v.task ? this.file(v.task) : null;
    if (v.task && !task) {
      new import_obsidian2.Notice("That task note is gone. Pick another one.");
      return;
    }
    await this.setRunning(this.running, this.paused, task ? { path: task.path, title: task.basename } : null);
    const file = task ?? await this.ensureDaily(v.day);
    const kind = this.fm(file).type === "meeting" ? "meeting" : "work";
    const activity = kind === "meeting" ? "meeting" : "work";
    if (endMs === null) {
      await this.startTimer(file, kind, { at: startMs, label: v.text, activity, back, target: v.focus });
      return;
    }
    const mins = Math.round((endMs - at(v.start)) / 6e4);
    if (mins < 1) {
      new import_obsidian2.Notice("Less than a minute, so nothing was saved.");
      return;
    }
    this.reward(await this.logSession({ path: file.path, title: file.basename, start: at(v.start), kind, activity, label: v.text }, mins, "", false));
  }
  /**
   * Starts timing a note. With ask, a "What are you doing?" box follows; the clock already runs from the moment
   * of starting, and the answer is attached when picked.
   */
  async startTimer(file, kind = "work", opts = {}) {
    const r = this.running;
    if (r) {
      if (r.path === file.path && !opts.back) {
        new import_obsidian2.Notice(`\u25B6 Already timing "${r.title}"`);
        return;
      }
      await this.stopTimer({ quiet: true, at: opts.at });
    }
    const activity = kind === "meeting" ? "meeting" : opts.activity ?? "work";
    const stillPaused = this.paused && this.paused.path !== file.path ? this.paused : null;
    const start = opts.at ?? Date.now();
    await this.setRunning({ path: file.path, title: file.basename, start, kind, activity, label: opts.label ?? "", back: opts.back ?? null, target: opts.target ?? 0, intent: opts.intent ?? "" }, stillPaused);
    this.goalShown = null;
    const askIntent = opts.intent === void 0 && kind !== "meeting" && activity !== "interrupt" ? () => this.askIntention(start) : void 0;
    const fm = this.fm(file);
    if (fm.type === "task" && (fm.status === "todo" || fm.status === "waiting")) {
      await this.app.fileManager.processFrontMatter(file, (m) => {
        m.status = "doing";
      });
    }
    const shown = this.isDaily(file.path) ? "today's note" : file.basename;
    if (opts.ask && kind !== "meeting") this.askActivity(`Started on "${file.basename}". What are you doing?`, askIntent);
    else {
      new import_obsidian2.Notice(`\u25B6 ${opts.label || kindOf(activity).label}
${shown}${opts.target ? ` \xB7 focus ${fmtDur(opts.target)}` : ""}${opts.intent ? `
\u{1F3AF} ${opts.intent}` : ""}
Only this. Anything else that pops up: Menu \u2192 I \u2192 remember it for later.`, 7e3);
      askIntent?.();
    }
  }
  /** Attaches "what I am doing" to the running timer without changing its start; `then` runs after either answer. */
  askActivity(heading, then) {
    const startedAt = this.running?.start;
    new ActivityModal(
      this.app,
      heading,
      (activity, label) => {
        void this.setActivity(activity, label, startedAt);
        then?.();
      },
      () => {
        new import_obsidian2.Notice(`\u25B6 Timing as ${kindOf(this.running?.activity).emoji} ${kindOf(this.running?.activity).label}`);
        then?.();
      }
    ).open();
  }
  /** The optional "Set your intention" box. The clock is already running; the answer is attached when given. */
  askIntention(startedAt) {
    const r = this.running;
    if (!r || r.start !== startedAt) return;
    const task = this.isDaily(r.path) ? r.label || "this session" : r.title;
    new IntentionModal(this.app, task, (intent) => {
      if (intent) void this.setIntention(intent, startedAt);
    }).open();
  }
  async setIntention(intent, startedAt) {
    await this.loadRunning();
    const r = this.running;
    if (!r || r.start !== startedAt) return;
    await this.setRunning({ ...r, intent });
    new import_obsidian2.Notice(`\u{1F3AF} Intention set: ${intent}
When you stop, you'll be asked if you got there.`, 6e3);
  }
  async setActivity(activity, label, startedAt) {
    await this.loadRunning();
    const r = this.running;
    if (!r || startedAt !== void 0 && r.start !== startedAt) return;
    await this.setRunning({ ...r, activity, label: label.replace(/\s+/g, " ").trim() });
    const k = kindOf(activity);
    new import_obsidian2.Notice(`\u25B6 ${k.emoji} ${label || k.label} \xB7 ${r.title}`);
  }
  async requestStop(withNote) {
    const r = this.running;
    if (!r) {
      new import_obsidian2.Notice("No timer is running.");
      return;
    }
    const at = Date.now();
    const mins = Math.round((at - r.start) / 6e4);
    const finish = (override) => {
      const done = (mark) => void this.stopTimer({ mins: override, at, mark }).then(() => this.offerBack(r));
      if (withNote) {
        new PromptModal(this.app, "What did you do? (a few words)", (note) => void this.stopTimer({ note, mins: override, at }).then(() => this.offerBack(r))).open();
        return;
      }
      this.askOutcome(r, done);
    };
    if (mins > this.store.settings.capMins) {
      new ForgotModal(this.app, r.title, mins, (picked) => {
        if (picked === null) void this.discard();
        else finish(picked);
      }).open();
      return;
    }
    finish();
  }
  /** One honest tap after a session you promised: did you do it? Skipped for interruptions and sessions with no promise. */
  askOutcome(r, then) {
    const promise = r.intent || r.label;
    if (!promise || r.activity === "interrupt" || r.kind === "meeting") {
      then("");
      return;
    }
    new OutcomeModal(this.app, r.intent ? `\u{1F3AF} ${r.intent}` : promise, then).open();
  }
  /** After an interruption is stopped: one tap to go back to the paused task. */
  offerBack(r) {
    const back = r.back;
    if (!back) return;
    const yes = `Back to: ${back.title} (timer restarts)`;
    new PickModal(this.app, [yes, "No, leave the timer stopped"], (x) => x, "Interruption logged. Go back?", (pick2) => {
      if (pick2 === yes) void this.resumeBack(back);
    }).open();
  }
  async resumeBack(back) {
    const f = this.file(back.path);
    if (!f) {
      new import_obsidian2.Notice(`Could not find "${back.title}" any more.`);
      return;
    }
    await this.openFile(f);
    await this.startTimer(f, "work", { activity: back.activity, label: back.label, intent: back.intent ?? "" });
  }
  async goBack() {
    await this.loadRunning();
    const r = this.running;
    if (!r?.back) {
      new import_obsidian2.Notice("Nothing was paused by an interruption. To pick any task: Menu \u2192 R.");
      return;
    }
    const back = r.back;
    await this.stopTimer({});
    await this.resumeBack(back);
  }
  /**
   * Menu → I: a call, a message, someone at your desk or an urgent task. Deal with it now (what you were doing is
   * set aside and offered back afterwards), log one that already happened, or just note it for later.
   */
  interrupted() {
    const r = this.running;
    const choices = [
      ...INTERRUPT_TYPES.map((type) => ({ label: type, run: () => void this.interruptNow(type) })),
      { label: "\u{1F525} An urgent task", run: () => this.urgentTask() },
      { label: "\u23EA It is already over: log it", run: () => this.logPastInterruption() },
      { label: "\u{1F4E5} Remember it for later", run: () => this.captureInbox() }
    ];
    new PickModal(this.app, choices, (c) => c.label, r ? `What came up? ("${r.title}" will wait)` : "What came up?", (c) => c.run()).open();
  }
  /** Times the interruption from this moment; what was running is logged up to now and offered back when you stop. */
  async interruptNow(type, at = Date.now()) {
    await this.loadRunning();
    const r = this.running;
    const back = r ? backOf(r) : null;
    if (r) await this.stopTimer({ at, quiet: true });
    const daily = await this.ensureDaily(ymd(new Date(at)));
    await this.setRunning({ path: daily.path, title: "Interruption", start: at, kind: "work", activity: "interrupt", label: type, back });
    new import_obsidian2.Notice(`\u26A1 ${type}: the clock is running.${back ? `
"${back.title}" is waiting. Press Stop when you are done to go back.` : "\nPress Stop when you are done."}`, 9e3);
    new PromptModal(this.app, `${type}: who, or what about? (you can skip)`, (v) => {
      if (v) void this.setActivity("interrupt", `${type} \xB7 ${v}`, at);
    }, true).open();
  }
  /** Switch to another task right now; stopping it later offers to go back to what you were doing. */
  urgentTask() {
    const NEW = "\u2795 New task (type a name)";
    const current2 = this.running?.path;
    const tasks = this.openTasks().filter((f) => f.path !== current2);
    new PickModal(this.app, [NEW, ...tasks], (x) => typeof x === "string" ? x : x.basename, "Switch to which task?", (pick2) => {
      if (typeof pick2 !== "string") {
        void this.switchTo(pick2);
        return;
      }
      new PromptModal(this.app, "Urgent task (start with a verb)", (raw) => {
        const name = safeName(raw);
        if (!name) return;
        this.pickProject("Which project?", [NONE], (p) => {
          void (async () => {
            await this.loadRunning();
            const back = this.running ? backOf(this.running) : null;
            await this.createTask(name, p === NONE ? null : p, { back });
          })();
        });
      }).open();
    }).open();
  }
  async switchTo(file) {
    await this.loadRunning();
    const back = this.running ? backOf(this.running) : null;
    await this.openFile(file);
    this.beginTask(file, { back });
  }
  /** A call or chat that is already over: pick what and how long; it is logged ending now and taken out of the running timer. */
  logPastInterruption() {
    new PickModal(this.app, [...INTERRUPT_TYPES], (x) => x, "What was it?", (type) => {
      new PickModal(this.app, [5, 10, 15, 20, 30, 45, 60, 90], (m) => fmtDur(m), `How long did it take? (${type}, ending now)`, (mins) => {
        new PromptModal(this.app, `${type}: who or what about? (optional)`, (text) => void this.logPast(type, mins, text), true).open();
      }).open();
    }).open();
  }
  async logPast(type, mins, text) {
    await this.loadRunning();
    const now = Date.now();
    const start = now - mins * 6e4;
    const r = this.running;
    let skipped = "";
    const resumed = r ? { ...r, start: now } : null;
    if (r && resumed) {
      await this.setRunning(resumed, this.paused, this.pin, "keep");
      const before = r.start < start ? toMins(start - r.start) : 0;
      if (before > this.store.settings.capMins) skipped = `
The timer on "${r.title}" had run ${fmtDur(before)} before that, which was not logged. Use Menu \u2192 L if it was real.`;
      else if (before >= 1) await this.logSession(r, before, "", true, "", true);
      if (before < 1 || skipped) await this.safeLines("log past", () => this.clearRunningLines(r));
    }
    const daily = await this.ensureDaily(ymd(new Date(start)));
    const label = text ? `${type} \xB7 ${text}` : type;
    await this.logSession({ path: daily.path, title: "Interruption", start, kind: "work", activity: "interrupt", label }, mins, "", false);
    if (resumed) await this.safeLines("log past", () => this.writeRunningLines(resumed));
    if (r) new import_obsidian2.Notice(`\u25B6 Still timing "${r.title}" from now.${skipped}`, skipped ? 15e3 : 6e3);
  }
  // ---------- jot: a time-stamped line while working ----------
  /** Menu → J: a diary line with the time, e.g. "3:00 ate lunch". The timer is not touched. */
  /**
   * Ctrl+Shift+J: "3:00 ate lunch" + which note (any note) + where to write. The note and the write-to choice are
   * remembered until changed. Before a note was ever picked, the note being timed is suggested.
   */
  jot() {
    const s = this.store.settings;
    const remembered = s.jotTask === null ? this.running && !this.isDaily(this.running.path) ? this.running.path : "" : s.jotTask;
    const f = remembered ? this.file(remembered) : null;
    new JotModal(
      this.app,
      { task: f?.path ?? "", taskLabel: f?.basename ?? "", writeTo: s.jotWriteTo },
      (v) => void this.addJot(v),
      (q) => this.taskSuggestions(q)
    ).open();
  }
  async addJot(v) {
    const s = this.store.settings;
    s.jotTask = v.task;
    s.jotWriteTo = v.writeTo;
    await this.save();
    const now = /* @__PURE__ */ new Date();
    const parsed = leadingTime(oneLine(v.text), now);
    const clean = parsed.rest;
    if (!clean) return;
    await this.loadRunning();
    const r = this.running;
    const picked = /^\d\d:\d\d$/.test(v.time) ? v.time : null;
    const time = picked ?? parsed.time ?? hhmm(now);
    const tags = tagList(v.tags);
    const tail = tags ? ` ${tags}` : "";
    const daily = await this.ensureDaily(ymd(now));
    const target = v.task ? this.file(v.task) : null;
    const task = target && target.extension === "md" && target.path !== daily.path && !this.isDaily(target.path) ? target : null;
    const into = r && task && r.path === task.path && !picked && !parsed.time ? ` (${fmtDur(Math.max(0, Math.round((now.getTime() - r.start) / 6e4)))} in)` : "";
    const toTask = task !== null && v.writeTo !== "daily";
    const toDaily = task === null || v.writeTo !== "task";
    const inLog = s.quickUnder === "log";
    const heading = inLog ? this.logH() : this.notesH();
    const taskLine = inLog ? `- ${ymd(now)} ${time} ${QUICK_MARK} ${clean}${into}${tail}` : `- ${ymd(now)} ${time}${into} \xB7 ${clean}${tail}`;
    const dailyLine = inLog ? `- ${time} ${QUICK_MARK} ${task ? `[[${task.basename}]] \u2014 ` : ""}${clean}${tail}` : `- ${time}${task ? ` \xB7 [[${task.basename}]]` : ""} \xB7 ${clean}${tail}`;
    try {
      const top = s.newestFirst;
      if (task && toTask) await this.edit(task, (c) => insertUnderHeading(c, heading, taskLine, top));
      if (toDaily) await this.edit(daily, (c) => insertUnderHeading(c, heading, dailyLine, top));
    } catch (e) {
      console.error("Work OS Logger: jot", e);
      new import_obsidian2.Notice("Could not write the note. Nothing was saved. Try again.", 1e4);
      return;
    }
    const taskName = task && toTask ? `"${task.basename}"` : "";
    const where = taskName && toDaily ? `${taskName} and today\u2019s note` : taskName || "today\u2019s note";
    this.noticeOpening(`\u{1F4DD} ${time} logged in ${where}${tags ? ` \xB7 ${tags}` : ""}.${r ? `
\u25B6 Still timing "${r.title}".` : ""}`, task && toTask ? task : daily, null, 6e3);
  }
  // ---------- pause ----------
  /** Menu → C: pause what is running (its time so far is logged), or continue the paused one. */
  async pauseOrContinue() {
    await this.loadRunning();
    const r = this.running;
    if (r) return this.pause(r);
    if (this.paused) return this.continuePaused();
    new import_obsidian2.Notice("Nothing to pause. Start a timer first (Menu \u2192 S, T or R).");
  }
  async pause(r) {
    const at = Date.now();
    const mins = Math.round((at - r.start) / 6e4);
    const park = async (logMins) => {
      if (logMins === null) await this.setRunning(null);
      else await this.stopTimer({ mins: logMins, at, quiet: true });
      await this.setRunning(null, { ...r, start: at });
      new import_obsidian2.Notice(`\u23F8 Paused: ${r.title}${logMins ? ` \xB7 ${fmtDur(logMins)} logged` : ""}.
Menu \u2192 C (or the pause button) continues it.`, 8e3);
    };
    if (mins > this.store.settings.capMins) {
      new ForgotModal(this.app, r.title, mins, (picked) => void park(picked)).open();
      return;
    }
    await park(toMins(at - r.start) || null);
  }
  async continuePaused() {
    const p = this.paused;
    if (!p) return;
    const f = this.file(p.path);
    if (!f) {
      await this.setRunning(this.running, null);
      new import_obsidian2.Notice(`Could not find "${p.title}" any more, so the pause was cleared.`);
      return;
    }
    if (!this.isDaily(f.path)) await this.openFile(f);
    await this.startTimer(f, p.kind, { activity: p.activity, label: p.label, back: p.back ?? null, intent: p.intent ?? "" });
  }
  async discard() {
    await this.setRunning(null);
    new import_obsidian2.Notice("Timer cleared. Nothing logged.");
  }
  async stopTimer(opts = {}) {
    const r = this.running;
    if (!r) return;
    const end = opts.at ?? Date.now();
    const mins = opts.mins ?? toMins(end - r.start);
    await this.setRunning(null, this.paused, this.pin, "keep");
    if (mins < 1) {
      await this.safeLines("stop", () => this.clearRunningLines(r));
      if (!opts.quiet) new import_obsidian2.Notice("Less than 15 seconds. Nothing logged.");
      return;
    }
    this.reward(await this.logSession(r, mins, opts.note ?? "", !!opts.quiet, opts.mark ?? "", true));
  }
  /** Menu → E: log the step that just ended, keep the clock going, ask what comes next. */
  async stepDone() {
    await this.loadRunning();
    const r = this.running;
    if (!r) {
      const f = this.pinnedFile() ?? this.app.workspace.getActiveFile();
      if (!f) {
        new import_obsidian2.Notice("No timer is running and no note is open. Open your task (Menu \u2192 R) or make one (Menu \u2192 T).", 9e3);
        return;
      }
      this.beginTask(f);
      return;
    }
    const endAt = Date.now();
    const logged = await this.nextStep(r, endAt);
    if (logged) this.askActivity(`Step logged. What are you doing next on "${r.title}"?`);
  }
  /** Logs the running step up to endAt and keeps timing the same note from endAt. Returns false if nothing changed. */
  async nextStep(r, endAt) {
    await this.loadRunning();
    const cur = this.running;
    if (!cur || cur.path !== r.path || cur.start !== r.start) {
      new import_obsidian2.Notice("The timer was changed meanwhile (maybe on your other device). Nothing logged.");
      return false;
    }
    const mins = toMins(endAt - r.start);
    if (mins < 1) {
      new import_obsidian2.Notice("Less than 15 seconds since this step started, so nothing was logged. The timer keeps going.", 8e3);
      return false;
    }
    const s = this.store.settings;
    const doLog = async (m) => {
      const next = { ...r, start: endAt, label: "" };
      await this.setRunning(next, this.paused, this.pin, "keep");
      if (m !== null && await this.logSession({ ...r, start: endAt - m * 6e4 }, m, "", false, "", true) && s.celebrate) {
        const at = this.bannerEl?.getBoundingClientRect();
        if (at) blossom(activeDocument, new DOMRect(at.left, at.top, 32, at.height));
      }
      await this.safeLines("next step", () => this.writeRunningLines(next));
    };
    if (mins > this.store.settings.capMins) {
      new ForgotModal(this.app, r.title, mins, (picked) => void doLog(picked).then(() => this.askActivity("What are you doing next?"))).open();
      return false;
    }
    await doLog(mins);
    return true;
  }
  // ---------- the Log panel ----------
  /** L, the bottom bar and the clock button: the same Session screen. While timing it edits and stops the timer. */
  openQuickLog() {
    if (this.running) {
      new SessionModal(this.app, this.sessionState(null, true), (v) => void this.submitSession(v, true, null), () => void this.openMenu()).open();
      return;
    }
    const active = this.app.workspace.getActiveFile();
    this.beginTask(this.pinnedFile() ?? (active && this.fm(active).type === "task" ? active : null));
  }
  /** A Time Log line was typed or corrected by hand: bring the note's totals in line (writes only if they differ). */
  async syncTotals(file) {
    const fm = this.fm(file);
    if (fm.type === "task") {
      const spent = sumTimeLog(await this.app.vault.cachedRead(file), this.logHeadings());
      if (Number(fm.actual_mins) !== spent) {
        await this.app.fileManager.processFrontMatter(file, (m) => {
          m.actual_mins = spent;
        });
      }
    } else if (this.isDaily(file.path)) {
      await this.stampDaily(file);
    }
  }
  /** Keeps the day's totals as properties on the daily note, so Obsidian's own table views can show them. */
  async stampDaily(daily) {
    const st = parseDaily(await this.app.vault.read(daily), new Set(this.projects()), this.logHeadings());
    const fm = this.fm(daily);
    if (Number(fm.mins_logged) !== st.total || Number(fm.sessions) !== st.sessions) {
      await this.app.fileManager.processFrontMatter(daily, (m) => {
        m.mins_logged = st.total;
        m.sessions = st.sessions;
      });
    }
    this.dayCache.delete(daily.path);
  }
  /** With replaceRunning, the finished line takes the place of the timer's running line (added at start). */
  reward(c) {
    if (c && this.store.settings.celebrate) cheer(activeDocument, null, c);
  }
  /** Returns the card for a session worth one: not an interruption, not one you called distracted, not a silent save. */
  async logSession(r, mins, rawNote, quiet, mark = "", replaceRunning = false) {
    const start = new Date(r.start);
    const end = new Date(r.start + mins * 6e4);
    const date = ymd(start);
    const range = `${hhmm(start)}-${hhmm(end)}`;
    const note = rawNote.replace(/\s+/g, " ").trim();
    const file = this.file(r.path);
    const timedDaily = this.isDaily(r.path);
    const project = file && !timedDaily ? this.projectOf(file) : null;
    const k = kindOf(r.activity ?? (r.kind === "meeting" ? "meeting" : "work"));
    const title = timedDaily ? k.id === "interrupt" ? "Interruption" : "General work" : file ? file.basename : r.title;
    const what = [r.label ?? "", note].filter(Boolean).join(" \u2014 ");
    const detail = withIntent(what, r.intent);
    const tail = mark ? ` ${mark}` : "";
    const taskLine = `- ${date} ${range} [mins:: ${mins}] ${k.emoji}${detail ? " " + detail : ""}${tail}`;
    const links = timedDaily ? title : `[[${title}]]${project && project !== title ? ` \xB7 [[${project}]]` : ""}`;
    const dailyLine = `- ${range} [mins:: ${mins}] ${k.emoji} ${links}${detail ? " \u2014 " + detail : ""}${tail}`;
    const s = this.store;
    const isTask = !!file && !timedDaily;
    const toTask = isTask && s.settings.logTo !== "daily";
    const toDaily = !isTask || s.settings.logTo !== "task";
    const taskPath = file && toTask ? file.path : null;
    const before = await this.loadDays();
    let dailyAt = this.dailyPath(date);
    const put = (line) => (c) => replaceRunning ? upsertRunningLine(c, this.logH(), line, s.settings.newestFirst) : insertUnderHeading(c, this.logH(), line, s.settings.newestFirst);
    try {
      if (file && taskPath) {
        await this.edit(file, put(taskLine));
        const spent = sumTimeLog(await this.app.vault.read(file), this.logHeadings());
        await this.app.fileManager.processFrontMatter(file, (m) => {
          m.actual_mins = spent;
          m.last_worked = date;
        });
      }
      if (toDaily) {
        const daily = await this.ensureDaily(date);
        dailyAt = daily.path;
        await this.edit(daily, put(dailyLine));
        await this.stampDaily(daily);
      }
      if (replaceRunning) await this.clearRunningLines(r);
    } catch (e) {
      console.error("Work OS Logger: writing log", e);
      new import_obsidian2.Notice("Logger: could not write the time into a note. Nothing was counted. Try again.", 1e4);
      return null;
    }
    s.lastLog = { date, mins, title, taskPath, taskLine, dailyPath: dailyAt, dailyLine: toDaily ? dailyLine : "" };
    await this.save();
    const days = await this.refreshAll();
    if (quiet) return null;
    const goal = s.settings.dailyGoalMins;
    const dayBefore = before[date]?.total ?? 0;
    const dayNow = days[date]?.total ?? 0;
    const st = streak(days, this.today(), s.settings.skipWeekends);
    const reached = dayBefore < goal && dayNow >= goal;
    const sofar = `${fmtDur(dayNow)} of ${fmtDur(goal)} today \xB7 \u{1F525} ${st}-day streak`;
    const card = k.id === "interrupt" || mark === "\u{1F635}" ? null : {
      head: reached ? "Daily goal reached!" : `${fmtDur(mins)} ${k.id === "work" || k.id === "learn" ? "focused" : "logged"}`,
      what: `${reached ? `${fmtDur(mins)} \xB7 ` : ""}${r.label || asWords(title)}`,
      note: sofar,
      from: goal > 0 ? dayBefore / goal : 0,
      to: goal > 0 ? dayNow / goal : 1,
      big: reached
    };
    const lines = [`\u2714 ${fmtDur(mins)} \xB7 ${k.emoji} ${what || k.label} \xB7 ${title}${tail}`];
    if (!card || !s.settings.celebrate) {
      lines.push(sofar);
      if (reached) lines.push("\u{1F3AF} Daily goal reached!");
    }
    const lvBefore = level(totalAll(before)).level;
    const lvNow = level(totalAll(days)).level;
    if (lvNow > lvBefore) lines.push(`\u2B06 Level ${lvNow}!`);
    if (mark) {
      const daily = this.file(dailyAt);
      const c = daily ? countOutcomes(await this.app.vault.read(daily), this.logHeadings()) : {};
      lines.push(`Promises today: \u2705 ${c["\u2705"] ?? 0} \xB7 \u{1F7E1} ${c["\u{1F7E1}"] ?? 0} \xB7 \u{1F635} ${c["\u{1F635}"] ?? 0}`);
      if (mark === "\u{1F635}") lines.push("That's fine. Next time pick a shorter focus time, and park other thoughts with Menu \u2192 I.");
    }
    lines.push(
      taskPath && toDaily ? `Written at the bottom of "${title}" (Time Log) and in today's note.` : taskPath ? `Written at the bottom of "${title}" only (Log to: task note only).` : isTask ? "Written in today's note only (Log to: daily note only)." : "Written in today's note (Time Log)."
    );
    if (file && taskPath) this.noticeOpening(lines.join("\n"), file, taskLine);
    else this.noticeOpening(lines.join("\n"), await this.ensureDaily(date), dailyLine);
    return card;
  }
  async undoLast() {
    const l = this.store.lastLog;
    if (!l) {
      new import_obsidian2.Notice("Nothing to undo on this device.");
      return;
    }
    const task = l.taskPath ? this.file(l.taskPath) : null;
    if (task) {
      await this.edit(task, (c) => removeExactLine(c, l.taskLine, true));
      const spent = sumTimeLog(await this.app.vault.read(task), this.logHeadings());
      await this.app.fileManager.processFrontMatter(task, (m) => {
        m.actual_mins = spent;
      });
    }
    const daily = l.dailyLine ? this.file(l.dailyPath) : null;
    if (daily) {
      await this.edit(daily, (c) => removeExactLine(c, l.dailyLine, true));
      await this.stampDaily(daily);
    }
    this.store.lastLog = null;
    await this.save();
    await this.refreshAll();
    new import_obsidian2.Notice(`\u21A9 Removed: ${fmtDur(l.mins)} on ${l.title}`);
  }
  // ---------- pinned task and where to log ----------
  /** The pinned task's note, if it still exists. */
  pinnedFile() {
    return this.pin ? this.file(this.pin.path) : null;
  }
  prioEmoji(f) {
    const p = PRIORITIES.find((x) => x.id === parsePriority(this.fm(f).priority));
    return p ? `${p.emoji} ` : "";
  }
  /** Menu → Q: priority, then date, for the timed, pinned or open task (or one picked from the list). */
  setDatePriority() {
    const isTask = (f) => !!f && this.fm(f).type === "task";
    const timed = this.running ? this.file(this.running.path) : null;
    const pick2 = [timed, this.pinnedFile(), this.app.workspace.getActiveFile()].find(isTask);
    if (pick2) {
      this.askDatePriority(pick2);
      return;
    }
    const tasks = this.openTasks();
    if (tasks.length === 0) {
      new import_obsidian2.Notice("No open task notes. Menu \u2192 T makes one.");
      return;
    }
    new PickModal(this.app, tasks, (f) => `${this.prioEmoji(f)}${f.basename}`, "Set date & priority for which task?", (f) => this.askDatePriority(f)).open();
  }
  askDatePriority(file) {
    const fm = this.fm(file);
    const curP = parsePriority(fm.priority);
    const curD = fm.due ? String(fm.due).slice(0, 10) : "";
    const prios = [
      ...PRIORITIES.map((p) => ({ label: `${p.emoji} ${p.label}${curP === p.id ? " (now)" : ""}`, value: p.id })),
      { label: "No priority", value: null },
      { label: `Keep as is${curP ? ` (${curP})` : ""}`, value: "keep" }
    ];
    new PickModal(this.app, prios, (x) => x.label, `"${file.basename}": priority?`, (p) => {
      const today = this.today();
      const dates = [
        { label: `Today (${today})`, value: today },
        { label: `Tomorrow (${addDays(today, 1)})`, value: addDays(today, 1) },
        { label: `Friday (${nextWeekday(today, 5)})`, value: nextWeekday(today, 5) },
        { label: `Next Monday (${nextWeekday(addDays(today, 1), 1)})`, value: nextWeekday(addDays(today, 1), 1) },
        { label: `In a week (${addDays(today, 7)})`, value: addDays(today, 7) },
        { label: "Type a date\u2026", value: "type" },
        { label: "No date", value: null },
        { label: `Keep as is${curD ? ` (${curD})` : ""}`, value: "keep" }
      ];
      new PickModal(this.app, dates, (x) => x.label, `"${file.basename}": date?`, (d) => {
        if (d.value !== "type") {
          void this.writeDatePriority(file, p.value, d.value);
          return;
        }
        new PromptModal(this.app, "Date: 2026-12-01, today, tomorrow or +3 (days from today)", (raw) => {
          const date = parseDateInput(raw, today);
          if (date) void this.writeDatePriority(file, p.value, date);
          else new import_obsidian2.Notice(`"${raw}" is not a date I understand. Nothing was changed.`);
        }).open();
      }).open();
    }).open();
  }
  async writeDatePriority(file, priority, due) {
    await this.app.fileManager.processFrontMatter(file, (m) => {
      if (priority !== "keep") m.priority = priority ?? "";
      if (due !== "keep") m.due = due ?? "";
    });
    const p = PRIORITIES.find((x) => x.id === priority);
    const parts = [priority === "keep" ? "" : p ? `${p.emoji} ${p.label}` : "no priority", due === "keep" ? "" : due ? `\u{1F4C5} ${due}` : "no date"].filter(Boolean);
    new import_obsidian2.Notice(`${file.basename}: ${parts.join(" \xB7 ") || "unchanged"}`);
    this.scheduleListRefresh();
  }
  // ---------- tasks ----------
  /** Menu → T: one small screen. The "Add to" note and the task-note choice are remembered until changed. */
  newTask() {
    const s = this.store.settings;
    const dest = s.addTo ? this.file(s.addTo) : null;
    new AddTaskModal(
      this.app,
      { addTo: dest?.path ?? "", addToLabel: dest?.basename ?? "", makeNote: s.makeTaskNote, running: !!this.running },
      (v) => void this.addTask(v),
      (q) => this.taskSuggestions(q)
    ).open();
  }
  /** Where a checkbox goes inside the chosen note: under "Next (this week)" or "Tasks" if it has one, else a new "## Tasks" at the end. */
  listHeading(content) {
    const lines = content.split("\n").map((l) => l.trim());
    return ["## Next (this week)", "## Tasks"].find((h2) => lines.includes(h2)) ?? "## Tasks";
  }
  /**
   * Adds the task as a checkbox to the chosen note (any note, any folder). With "task note", also makes a note from the
   * Task Note template next to it (Tasks list → Task Notes folder, project home → the project's Tasks folder, any other
   * note → the same folder) and the checkbox links to it. Never stops a running timer by itself.
   */
  async addTask(v) {
    const s = this.store.settings;
    s.addTo = v.addTo;
    s.makeTaskNote = v.makeNote;
    await this.save();
    const name = safeName(v.name).slice(0, 120);
    if (!name) return;
    const list = (v.addTo ? this.file(v.addTo) : null) ?? this.file(F.tasksFile) ?? await this.createNote(F.tasksFile, STARTER.tasksFile);
    const project = this.projectOf(list);
    const projectHome = project ? `${pre(F.projects)}${project}/${project}.md` : "";
    let taskFile = null;
    let box = `- [ ] ${name}`;
    if (v.makeNote) {
      const parent = list.parent && !list.parent.isRoot() ? list.parent.path : "";
      const folder = list.path === F.tasksFile ? F.looseTasks : list.path === projectHome ? `${pre(F.projects)}${project}/Tasks` : parent;
      let fileName = fileSlug(name);
      if (!this.file(inFolder(folder, `${fileName}.md`)) && this.app.vault.getMarkdownFiles().some((f) => f.basename === fileName)) {
        fileName = `${fileName}_${fileSlug(project ?? list.basename)}`;
      }
      taskFile = await this.createNote(inFolder(folder, `${fileName}.md`), fill(await this.tpl("Task Note"), { title: name, date: this.today(), project: project ?? NONE, asked: "" }));
      box = `- [ ] [[${fileName}]]`;
    }
    await this.edit(list, (c) => c.includes(box) ? c : insertUnderHeading(c, this.listHeading(c), box));
    this.scheduleListRefresh();
    if (v.start) {
      await this.loadRunning();
      const back = this.running ? backOf(this.running) : null;
      if (taskFile) await this.openFile(taskFile);
      this.beginTask(taskFile ?? list, { back, text: taskFile ? "" : name });
      return;
    }
    this.noticeOpening(`\u{1F4DD} Added to "${list.basename}": ${name}${this.running ? `
\u25B6 Still timing "${this.running.title}".` : ""}`, taskFile ?? list, taskFile ? null : box, 7e3);
  }
  async createTask(rawName, project, opts = {}) {
    const { start = true, open = true, asked = "" } = opts;
    const date = this.today();
    const folder = project ? `${pre(F.projects)}${project}/Tasks` : F.looseTasks;
    let name = fileSlug(rawName);
    if (!this.file(`${folder}/${name}.md`) && this.app.vault.getMarkdownFiles().some((f) => f.basename === name)) {
      name = `${name}_${fileSlug(project ?? "general")}`;
    }
    const path = `${folder}/${name}.md`;
    const isNew = !this.file(path);
    const file = await this.createNote(path, fill(await this.tpl("Task Note"), { title: rawName, date, project: project ?? NONE, asked }));
    if (isNew) {
      const box = `- [ ] [[${name}]]`;
      const home = project ? this.file(`${pre(F.projects)}${project}/${project}.md`) : null;
      const list = home ?? this.file(F.tasksFile);
      if (list) await this.edit(list, (c) => insertUnderHeading(c, home ? "## Tasks" : "## Next (this week)", box));
    }
    if (open) await this.openFile(file);
    if (start) this.beginTask(file, { back: opts.back ?? null });
    else this.noticeOpening(`\u{1F4DD} Task added for later: ${name}${this.running ? `
Still timing "${this.running.title}".` : ""}`, file, null, 7e3);
    return file;
  }
  openTasks() {
    const key = (f) => String(this.fm(f).last_worked ?? this.fm(f).created ?? "");
    return this.app.vault.getMarkdownFiles().filter((f) => !f.path.startsWith(F.templates + "/") && this.fm(f).type === "task" && this.fm(f).status !== "done").sort((a, b) => key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0);
  }
  resumeTask() {
    const tasks = this.openTasks();
    if (tasks.length === 0) {
      new import_obsidian2.Notice("No open tasks. Open the menu and press T to make one.");
      return;
    }
    const label = (f) => {
      const spent = Number(this.fm(f).actual_mins) || 0;
      const due = this.fm(f).due ? ` \xB7 \u{1F4C5} ${String(this.fm(f).due).slice(0, 10)}` : "";
      return `${this.prioEmoji(f)}${f.basename} \xB7 ${this.projectOf(f) ?? NONE}${due}${spent ? ` \xB7 ${fmtDur(spent)} so far` : ""}`;
    };
    new PickModal(this.app, tasks, label, "Resume which task?", (f) => {
      void (async () => {
        await this.openFile(f);
        this.beginTask(f);
      })();
    }).open();
  }
  async finishTask() {
    const file = this.app.workspace.getActiveFile();
    if (!file || this.fm(file).type !== "task") {
      new import_obsidian2.Notice("Open the task note you finished first (Menu \u2192 R lists your open tasks).");
      return;
    }
    await this.finishTaskFile(file);
  }
  /** `at` is the tick you made, where the petals start. */
  async finishTaskFile(file, at = null, flower2 = this.store.settings.celebrate) {
    if (this.running?.path === file.path) await this.stopTimer({ quiet: true });
    if (this.pin?.path === file.path) {
      await this.setRunning(this.running, this.paused, null);
      new import_obsidian2.Notice(`\u{1F4CC} Pin cleared: "${file.basename}" is finished.`);
    }
    const date = this.today();
    await this.app.fileManager.processFrontMatter(file, (m) => {
      m.status = "done";
      m.done = date;
    });
    const name = file.basename;
    const box = `- [ ] [[${name}]]`;
    const re = new RegExp(`^(\\s*)- \\[ \\] \\[\\[${escapeRe(name)}\\]\\].*$`, "m");
    for (const list of this.app.vault.getMarkdownFiles()) {
      if (list.path === file.path || list.path.startsWith(F.templates + "/")) continue;
      if (!(await this.app.vault.cachedRead(list)).includes(box)) continue;
      await this.edit(list, (c) => c.replace(re, `$1- [x] [[${name}]] \u2705 ${date}`));
    }
    const days = await this.refreshAll();
    const ws = weekStart(date);
    let weekDone = 0;
    for (const [d, v] of Object.entries(days)) if (d >= ws) weekDone += v.done.length;
    if (!days[date]?.done.includes(name)) weekDone += 1;
    const week = `${weekDone} task${weekDone === 1 ? "" : "s"} finished this week`;
    if (flower2) cheer(activeDocument, at, this.finishCheer(file, week));
    new import_obsidian2.Notice(`\u2705 Finished: ${name}
${flower2 ? "" : `${week}.
`}Last step: fill "Explain it" (5 short lines).`, 8e3);
  }
  /** The petals are the project's finished tasks. A task with no project, or alone in it, is a whole flower. */
  finishCheer(file, week) {
    const project = this.projectOf(file);
    const all = project === null ? [] : this.app.vault.getMarkdownFiles().filter((f) => !f.path.startsWith(F.templates + "/") && this.fm(f).type === "task" && this.projectOf(f) === project);
    if (all.length < 2) return { head: "Task finished", what: asWords(file.basename), note: week, from: 0, to: 1, big: false };
    const done = all.filter((f) => f.path === file.path || this.fm(f).status === "done").length;
    const last = done === all.length;
    return {
      head: last ? `All ${done} tasks done!` : `${done} of ${all.length} done`,
      what: asWords(file.basename),
      note: `${asWords(project ?? "")} \xB7 ${week}`,
      from: (done - 1) / all.length,
      to: done / all.length,
      big: last
    };
  }
  // ---------- meetings ----------
  startMeeting() {
    const series = [...this.store.settings.meetingSeries, OTHER];
    new PickModal(this.app, series, (x) => x, "Which meeting?", (pick2) => {
      if (pick2 === OTHER) new PromptModal(this.app, "Meeting name", (v) => void this.createMeeting(safeName(v))).open();
      else void this.createMeeting(pick2);
    }).open();
  }
  async createMeeting(series) {
    if (!series) return;
    const date = this.today();
    const title = `${date} ${series}`;
    const fileName = `${date}_${fileSlug(series)}`;
    const path = `${pre(F.meetings)}${fileName}.md`;
    let previous = "none (first one)";
    let carryover = "- none";
    const folder = this.app.vault.getAbstractFileByPath(F.meetings);
    if (folder instanceof import_obsidian2.TFolder && !this.file(path)) {
      const prev = folder.children.filter((c) => c instanceof import_obsidian2.TFile && (c.basename.endsWith(`_${fileSlug(series)}`) || c.basename.endsWith(` ${series}`)) && c.basename.slice(0, 10) < date).sort((a, b) => a.basename < b.basename ? 1 : -1)[0];
      if (prev) {
        previous = `[[${prev.basename}]]`;
        const open = (await this.app.vault.read(prev)).split("\n").filter((l) => /^\s*- \[ \] \S/.test(l));
        if (open.length) carryover = open.map((l) => l.trim()).join("\n");
      }
    }
    const file = await this.createNote(path, fill(await this.tpl("Meeting"), { title, date, series, previous, carryover }));
    await this.openFile(file);
    await this.startTimer(file, "meeting");
  }
  // ---------- projects ----------
  newProject() {
    new PromptModal(this.app, "New project name", (raw) => void this.createProject(raw)).open();
  }
  async createProject(raw, opts = {}) {
    const title = safeName(raw);
    const name = fileSlug(raw);
    if (!name) return null;
    const base = `${pre(F.projects)}${name}`;
    const vars = { title, project: name, date: this.today() };
    await this.ensureFolder(`${base}/Tasks`);
    const home = await this.createNote(`${base}/${name}.md`, fill(await this.tpl("Project"), vars));
    for (const part of PROJECT_PARTS) {
      await this.createNote(`${base}/${name}_${part}.md`, fill(await this.tpl(`Project ${part}`), vars));
    }
    const index = this.file(F.projectsIndex);
    if (index) {
      const link = `- [[${name}]]`;
      await this.edit(index, (c) => c.includes(link) ? c : insertUnderHeading(c, "## Active", link));
    }
    if (opts.open !== false) await this.openFile(home);
    new import_obsidian2.Notice(`Project "${name}" created with Info, Learning Notes, Explain It and Tasks.`);
    return name;
  }
  async captureClipboard() {
    let text = "";
    try {
      text = (await navigator.clipboard.readText()).trim();
    } catch {
    }
    if (!text) {
      new import_obsidian2.Notice("Nothing copied (or Obsidian cannot read the clipboard). Copy the message or answer first.");
      return;
    }
    const sources = ["Message or chat", "AI answer (check before trusting)", "Email", "Document or web page", "Meeting", "Other"];
    new PickModal(this.app, sources, (x) => x, "Where is this from?", (src) => void this.placeCaptured(text, src.replace(/ \(.*\)$/, ""))).open();
  }
  /** Full text goes to the project's Info & Messages; the open task gets a one-line link to it. */
  async placeCaptured(text, source) {
    const active = this.app.workspace.getActiveFile();
    const task = active && this.fm(active).type === "task" ? active : null;
    const here = active ? this.projectOf(active) : null;
    if (task) {
      await this.appendToTask(task, text, source);
      return;
    }
    if (here && this.projects().includes(here)) {
      await this.appendInfo(here, text, false, source, null);
      return;
    }
    this.pickProject("Save the copied text where?", [TO_INBOX], (p) => {
      if (p === TO_INBOX) void this.addToInbox(`${source}: ${text}`);
      else void this.appendInfo(p, text, false, source, null);
    });
  }
  stamp() {
    const now = /* @__PURE__ */ new Date();
    return `${ymd(now)} ${hhmm(now)}`;
  }
  async appendInfo(project, text, quiet = false, source = "", task = null) {
    const old = this.file(`${pre(F.projects)}${project}/${project} - Info & Messages.md`);
    const path = `${pre(F.projects)}${project}/${project}_Info.md`;
    const file = old ?? await this.createNote(path, fill(await this.tpl("Project Info"), { project, title: project.replace(/_/g, " "), date: this.today() }));
    const quoted = text.split("\n").map((l) => `> ${l}`).join("\n");
    const when = this.stamp();
    const entry = `### ${when}${source ? ` \xB7 ${source}` : ""}${task ? ` \xB7 [[${task.basename}]]` : ""}
${quoted}
`;
    await this.edit(file, (c) => {
      const marker = "## Log";
      const i = c.indexOf(marker);
      if (i === -1) return c.replace(/\s+$/, "") + `

${marker}

${entry}`;
      const lineEnd = c.indexOf("\n", i);
      const at = lineEnd === -1 ? c.length : lineEnd + 1;
      return c.slice(0, at) + "\n" + entry + c.slice(at);
    });
    if (task) {
      const flat = oneLine(text);
      const preview = flat.length > 60 ? flat.slice(0, 60) + "\u2026" : flat;
      const line = `- ${when} \xB7 ${source || "Saved"} \u2192 [[${file.basename}]]: ${preview}`;
      await this.edit(task, (c) => insertUnderHeading(c, GATHER, line));
    }
    if (!quiet) this.noticeOpening(`Added to "${file.basename}", under Log.`, file, null, 7e3);
  }
  /** A task with no project keeps the copied text inside its own Gather section. */
  async appendToTask(task, text, source) {
    const quoted = text.split("\n").map((l) => `    > ${l}`).join("\n");
    const head = `- ${this.stamp()} \xB7 ${source}:`;
    await this.edit(task, (c) => insertUnderHeading(c, GATHER, `${head}
${quoted}`));
    this.noticeOpening(`Added to "${task.basename}", under 2 Gather.`, task, head, 7e3);
  }
  // ---------- reports ----------
  async copyStatus() {
    const date = this.today();
    const auto = buildStatus(await this.loadDays(), date);
    const daily = await this.ensureDaily(date);
    await this.edit(daily, (c) => replaceAutoBlock(c, "status", auto));
    const content = await this.app.vault.read(daily);
    const extra = content.split("\n").filter((l) => /^\*\*(Blocked|Next)/.test(l.trim()));
    const text = [`Status ${date}`, auto.replace(/\*\*/g, ""), ...extra.map((l) => l.replace(/\*\*/g, ""))].join("\n");
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
    }
    new import_obsidian2.Notice(copied ? "Status copied. Paste it into your chat." : "Status written into today's note (could not reach the clipboard).");
  }
  async weeklyReport() {
    const ws = weekStart(this.today());
    const label = isoWeekLabel(ws);
    const path = `${pre(F.weekly)}${label}.md`;
    const file = await this.createNote(path, fill(await this.tpl("Weekly Review"), { date: ws, title: label, "monday:YYYY-MM-DD": ws }));
    const block = buildWeekBlock(await this.loadDays(), ws);
    await this.edit(file, (c) => replaceAutoBlock(c, "week", block));
    await this.openFile(file);
    new import_obsidian2.Notice("Weekly report updated with this week's numbers.");
  }
};
var FolderSuggest = class extends import_obsidian2.AbstractInputSuggest {
  constructor(app, input) {
    super(app, input);
    this.input = input;
  }
  getSuggestions(query) {
    const q = query.toLowerCase();
    return this.app.vault.getAllLoadedFiles().filter((f) => f instanceof import_obsidian2.TFolder && !f.isRoot() && f.path.toLowerCase().includes(q)).slice(0, 50);
  }
  renderSuggestion(folder, el) {
    el.setText(folder.path);
  }
  selectSuggestion(folder) {
    this.setValue(folder.path);
    this.input.dispatchEvent(new Event("input"));
    this.close();
  }
};
var NoteSuggest = class extends import_obsidian2.AbstractInputSuggest {
  constructor(app, input) {
    super(app, input);
    this.input = input;
  }
  getSuggestions(query) {
    const q = query.toLowerCase();
    return this.app.vault.getMarkdownFiles().filter((f) => f.path.toLowerCase().includes(q)).slice(0, 50);
  }
  renderSuggestion(file, el) {
    el.setText(file.path.replace(/\.md$/, ""));
  }
  selectSuggestion(file) {
    this.setValue(file.path.replace(/\.md$/, ""));
    this.input.dispatchEvent(new Event("input"));
    this.close();
  }
};
var LoggerSettings = class extends import_obsidian2.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    const s = this.plugin.store.settings;
    containerEl.empty();
    const changed = async (refresh = true) => {
      await this.plugin.save();
      if (refresh) this.plugin.scheduleApply();
    };
    new import_obsidian2.Setting(containerEl).setName("Use Work OS in this vault").setDesc("Detect reads your Daily notes / Periodic Notes / Templates settings. Set up makes the folders and the few notes Work OS needs (nothing existing is changed).").addButton(
      (b) => b.setButtonText("Detect from this vault").onClick(async () => {
        const found = await this.plugin.detectFromVault();
        new import_obsidian2.Notice(found ? `Found: ${found}` : "Nothing to detect. Fill in the folders below.", 8e3);
        this.display();
      })
    ).addButton((b) => b.setButtonText("Set up this vault").setCta().onClick(() => void this.plugin.setUpVault()));
    new import_obsidian2.Setting(containerEl).setName("Daily notes").setHeading();
    this.folder(containerEl, "Daily notes folder", "Where one note per day lives.", "daily", changed);
    const preview = () => `Today's note: ${this.plugin.todayPathPreview()}`;
    const fmt = new import_obsidian2.Setting(containerEl).setName("Daily note name").setDesc(preview()).addText(
      (t) => t.setPlaceholder("YYYY-MM-DD").setValue(s.dailyFormat).onChange(async (v) => {
        s.dailyFormat = v.trim() || "YYYY-MM-DD";
        fmt.setDesc(preview());
        await changed();
      })
    );
    new import_obsidian2.Setting(containerEl).setName("Daily note template").setDesc('Leave empty to use "Daily" in the templates folder.').addText((t) => {
      new NoteSuggest(this.app, t.inputEl);
      t.setPlaceholder("90 Templates/Daily").setValue(s.dailyTemplate).onChange(async (v) => {
        s.dailyTemplate = v.trim();
        await changed(false);
      });
    });
    new import_obsidian2.Setting(containerEl).setName("Logs").setHeading();
    new import_obsidian2.Setting(containerEl).setName("Time log heading").setDesc("Time lines are written under this heading in task and daily notes. Any level: ## Time Log, ### \u23F1 Log. Lines under the old ## Time Log still count.").addText(
      (t) => t.setPlaceholder(TIME_LOG).setValue(s.logHeading).onChange(async (v) => {
        s.logHeading = v;
        await changed();
      })
    );
    new import_obsidian2.Setting(containerEl).setName(`${QUICK_LOG} (Ctrl+Shift+J) writes under`).setDesc(`Time log (default): one timeline per day, with ${QUICK_MARK} lines between the timed sessions. They are never counted as time.`).addDropdown((d) => {
      d.addOption("log", "The time log heading");
      d.addOption("notes", "The notes heading");
      d.setValue(s.quickUnder).onChange(async (v) => {
        s.quickUnder = v === "notes" ? "notes" : "log";
        await changed(false);
      });
    });
    new import_obsidian2.Setting(containerEl).setName("Notes heading").setDesc(`Used by ${QUICK_LOG} when it is set to write under the notes heading.`).addText(
      (t) => t.setPlaceholder(JOTS).setValue(s.notesHeading).onChange(async (v) => {
        s.notesHeading = v;
        await changed(false);
      })
    );
    new import_obsidian2.Setting(containerEl).setName("Newest at the top").setDesc("Off: new lines go at the bottom of the section. On: right under the heading.").addToggle(
      (t) => t.setValue(s.newestFirst).onChange(async (v) => {
        s.newestFirst = v;
        await changed(false);
      })
    );
    new import_obsidian2.Setting(containerEl).setName("Write to").setDesc("For work on a task. Also on the Start screen. Work with no task always goes to the daily note.").addDropdown((d) => {
      for (const o of LOG_TO) d.addOption(o.id, o.label);
      d.setValue(s.logTo).onChange(async (v) => {
        const pick2 = LOG_TO.find((o) => o.id === v);
        if (!pick2) return;
        s.logTo = pick2.id;
        await changed(false);
      });
    });
    new import_obsidian2.Setting(containerEl).setName("Folders").setHeading();
    this.folder(containerEl, "Tasks folder", "Tasks.md, All_Tasks.md, and task notes with no project (in its Tasks folder). Put the projects folder inside it to keep all work in one place.", "tasks", changed);
    this.folder(containerEl, "Projects folder", "One folder per project.", "projects", changed);
    this.folder(containerEl, "Templates folder", "Daily, Task Note, Meeting, Project\u2026 Built-in ones are used when a template is missing.", "templates", changed);
    this.folder(containerEl, "Work OS notes folder", "Home (scoreboard), Now (the running timer) and File History.", "system", changed);
    this.folder(containerEl, "Inbox folder", "Inbox.md, and notes waiting to be sorted.", "inbox", changed);
    this.folder(containerEl, "Weekly notes folder", "Where the weekly report (2026-W47) is written.", "weekly", changed);
    this.folder(containerEl, "Meetings folder", "", "meetings", changed);
    this.folder(containerEl, "Archive folder", "", "archive", changed);
    containerEl.createEl("p", { cls: "setting-item-description", text: "Changing a folder does not move notes that are already there." });
    new import_obsidian2.Setting(containerEl).setName("Goals").setHeading();
    const num = (name, desc, get, set) => new import_obsidian2.Setting(containerEl).setName(name).setDesc(desc).addText((t) => {
      t.inputEl.type = "number";
      t.inputEl.min = "1";
      t.setValue(String(get())).onChange(async (v) => {
        const n = parseInt(v, 10);
        if (!isNaN(n) && n > 0) {
          set(n);
          await changed();
        }
      });
    });
    num("Daily goal (minutes)", "Logged minutes that fill the daily bar.", () => s.dailyGoalMins, (n) => s.dailyGoalMins = n);
    num("Forgotten-timer check (minutes)", "If one session is longer than this, you are asked what to keep.", () => s.capMins, (n) => s.capMins = n);
    new import_obsidian2.Setting(containerEl).setName("Focus check-in").setDesc('While a timer runs, ask "Still focused?" this often. Focused answers in a row build a run.').addDropdown((d) => {
      for (const m of CHECK_IN_CHOICES) d.addOption(String(m), m === 0 ? "Off" : `Every ${m} minutes`);
      d.setValue(String(s.checkInMins)).onChange(async (v) => {
        s.checkInMins = parseInt(v, 10) || 0;
        await changed();
      });
    });
    new import_obsidian2.Setting(containerEl).setName('"Working on" banner').setDesc("A small bar that shows what you are timing, the clock and the next check-in.").addToggle(
      (t) => t.setValue(s.focusBanner).onChange(async (v) => {
        s.focusBanner = v;
        await changed();
      })
    );
    new import_obsidian2.Setting(containerEl).setName("Celebrate finished work").setDesc("A flower opens when you finish a task or save time. Its petals are the project's finished tasks, or how much of your daily goal is done. Petals fall when all of it is.").addToggle(
      (t) => t.setValue(s.celebrate).onChange(async (v) => {
        s.celebrate = v;
        await changed();
      })
    ).addButton((b) => b.setButtonText("Show me").onClick(() => cheer(containerEl.ownerDocument, b.buttonEl.getBoundingClientRect(), { head: "3 of 5 done", what: "This is what finishing a task looks like", note: "Project \xB7 4 tasks finished this week", from: 0.4, to: 0.6, big: false })));
    new import_obsidian2.Setting(containerEl).setName("Weekends do not break the streak").addToggle(
      (t) => t.setValue(s.skipWeekends).onChange(async (v) => {
        s.skipWeekends = v;
        await changed();
      })
    );
    new import_obsidian2.Setting(containerEl).setName("Recurring meetings").setDesc("One name per line. These appear when you start a meeting.").addTextArea(
      (t) => t.setValue(s.meetingSeries.join("\n")).onChange(async (v) => {
        s.meetingSeries = v.split("\n").map((x) => safeName(x)).filter(Boolean);
        await changed(false);
      })
    );
  }
  folder(el, name, desc, key, changed) {
    const s = this.plugin.store.settings;
    new import_obsidian2.Setting(el).setName(name).setDesc(desc).addText((t) => {
      new FolderSuggest(this.app, t.inputEl);
      t.setPlaceholder(DEFAULT_FOLDERS[key] || "(vault root)").setValue(s.folders[key]).onChange(async (v) => {
        s.folders[key] = cleanFolder(v);
        await changed();
      });
    });
  }
};
