// Runs the real plugin on a vault in memory. The first tests run version 1.4.1 beside it: the same work must give the same lines.
// @ts-expect-error node types aren't installed; the plugin itself never uses node.
import { computerPlace } from "../../shared/banner";
import test, { mock } from "node:test";
// @ts-expect-error same reason.
import assert from "node:assert/strict";
// @ts-expect-error same reason.
import { readFileSync } from "node:fs";
import * as obsidian from "./obsidian";
import DayLogger from "../src/main";
import { parseData } from "../src/data";
import { finishLine, formatLine, noteLine } from "../src/lines";

const box: { exports: any } = { exports: {} };
new Function("module", "exports", "require", readFileSync("backup-1.4.1/main.js", "utf8"))(box, box.exports, () => obsidian);
const Old = box.exports.default;

const DAY = "2026-12-26";
const at = (t: string): Date => new Date(`${DAY}T${t}:00`);
const FILES = { "2026-12-26.md": "# Day\n\n## ☀️ Karma: Log\n- 07:00 Woke up\n\n## Night\n", "T/Report.md": "---\ntags: [task]\n---\n# Report\n\n## Time log\n- 2026-12-20 10:00-10:30 **Old** _30 min_\n", "T/Second.md": "# Second\n" };
const SETTINGS = { dailyHeading: "## Log", timeStyle: "plain" };

async function make(Type: any, settings: object = SETTINGS, plugins: Record<string, unknown> = {}, session: unknown = null): Promise<any> {
  const app = obsidian.makeApp(FILES, plugins);
  const p = new Type(app, { id: "day-logger" });
  p.saved = { settings, session };
  await p.onload();
  return p;
}
const state = (p: any): unknown => ({ day: p.app.text("2026-12-26.md"), report: p.app.text("T/Report.md"), second: p.app.text("T/Second.md"), front: [...p.app.front] });
const clockAt = (t: string): void => mock.timers.setTime(at(t).getTime());
const own = (path: string): any => ({ path, title: path.split("/").pop()?.replace(".md", ""), own: true });

test.beforeEach(() => mock.timers.enable({ apis: ["Date"], now: at("12:00") }));
test.afterEach(() => mock.timers.reset());

/** What 1.4.1 wrote, in today's form: the time first, and what you said below. */
const modern = (text: string): string => text.split("\n").map((l) => {
  const m = l.includes("2026-12-20") ? null : /^- `?((?:\d{4}-\d{2}-\d{2} )?\d{2}:\d{2}(?:-\d{2}:\d{2})?)`? (▶ )?(\*\*.*?\*\*)(?: _(.*?)_)?( \(.*?\))?(?: — (.*?))?(?: ?✔ (.*))?$/.exec(l);
  if (!m) return l;
  const long = m[2] ? "▶ running" : m[4]?.replace(" min", "m").replace("h 0", "h ");
  return [`- ${m[1]} · ${long ? `${long} · ` : ""}${m[3]}${m[5] ?? ""}`, ...(m[6] ? [`\t- Details: ${m[6]}`] : []), ...(m[7] ? [`\t- Result: ${m[7]}`] : []), // 1.4.1 dropped the details when you switched task.
    ...(l.includes("(switched to") ? ["\t- Details: outline"] : [])].join("\n");
}).join("\n");
const old = (p: any): any => ({ ...(state(p) as any), day: modern(p.app.text("2026-12-26.md")), report: modern(p.app.text("T/Report.md")), second: modern(p.app.text("T/Second.md")) });

for (const settings of [SETTINGS, {}]) {
  test(`the same records as 1.4.1, in one style: ${JSON.stringify(settings)}`, async () => {
    const a = await make(Old, settings), b = await make(DayLogger, settings);
    for (const [from, to, path, saveTo] of [["09:00", null, null, "both"], ["08:00", "08:45", "T/Report.md", "both"], ["07:30", "09:05", "T/Report.md", "task"], ["10:00", "10:10", "T/Report.md", "daily"]] as const) {
      const [s, e] = [at(from), to ? at(to) : null];
      await a.logActivity({ text: "Did it\nwell", at: s, until: e, taskPath: saveTo === "daily" ? null : path, toDaily: saveTo !== "task" });
      await b.log({ kind: "activity", text: "Did it\nwell", at: s, until: e, target: path && saveTo !== "daily" ? own(path) : null, saveTo });
    }
    assert.deepEqual(state(b), old(a));
    clockAt("13:00");
    await a.startSession({ title: "Write", details: "outline", taskPath: "T/Report.md", toDaily: true });
    await b.start({ title: "Write", details: "outline", target: own("T/Report.md"), saveTo: "both", startedAt: new Date(), remind: 0 });
    assert.deepEqual(state(b), old(a));
    clockAt("13:20");
    await a.switchTask(a.app.vault.getAbstractFileByPath("T/Second.md"));
    await b.switchTask(own("T/Second.md"));
    assert.deepEqual(state(b), old(a));
    clockAt("14:05");
    await a.stopSession("first draft");
    await b.stop(undefined, new Date(), "first draft");
    assert.deepEqual(state(b), old(a));
    assert.equal(b.session, null);
  });
}

test("a timer started by 1.4.1 is finished by 2.0", async () => {
  const a = await make(Old);
  clockAt("13:00");
  await a.startSession({ title: "Write", details: "", taskPath: "T/Report.md", toDaily: true });
  const b = await make(DayLogger, SETTINGS, {}, a.saved.session);
  b.app = a.app;
  clockAt("13:30");
  await b.stop();
  assert.match(b.app.text("2026-12-26.md"), /- 13:00-13:30 · 30m · \*\*Write\*\* \(\[\[Report\]\]\)\n/);
  assert.match(b.app.text("T/Report.md"), /- 2026-12-26 13:00-13:30 · 30m · \*\*Write\*\*/);
  assert.equal(/running/.test(b.app.text("2026-12-26.md") + b.app.text("T/Report.md")), false);
});

test("a note has its own mark, and may have its own heading and tag; a thought's old settings are kept", async () => {
  const p = await make(DayLogger, { ...SETTINGS, places: { thought: { heading: "## Night", tag: "seen" } } });
  await p.log({ kind: "note", text: "x\ny #idea", at: at("10:00"), until: null, target: null, saveTo: "both" });
  assert.equal(p.app.text("2026-12-26.md"), "# Day\n\n## ☀️ Karma: Log\n- 07:00 Woke up\n\n## Night\n- 10:00 · 📝 **Note:** x y #idea #seen\n");
  assert.equal(noteLine("note", "10:00", "x", "[[A]]", ""), "- 10:00 · 📝 **Note:** x ([[A]])");
});

test("only a time and what you did: one line, nothing else", async () => {
  const p = await make(DayLogger);
  await p.log({ kind: "activity", text: "Brushing", at: at("10:23"), until: at("10:33"), target: null, saveTo: "both" });
  await p.log({ kind: "activity", text: "Came home", at: at("10:40"), until: null, target: null, saveTo: "both" });
  assert.match(p.app.text("2026-12-26.md"), /\n- 10:23-10:33 · 10m · \*\*Brushing\*\*\n- 10:40 · \*\*Came home\*\*\n/);
});

test("pause saves the time so far, resume starts a new line, and both add up", async () => {
  const p = await make(DayLogger);
  clockAt("13:00");
  await p.start({ title: "Meeting", why: "", details: "", target: null, saveTo: "both", startedAt: new Date(), remind: 0 });
  clockAt("13:20");
  await p.pause();
  assert.match(p.app.text("2026-12-26.md"), /13:00-13:20 · 20m · \*\*Meeting\*\*/);
  assert.deepEqual(p.api.running(), { label: "Meeting", paused: true });
  // Obsidian closes and opens again meanwhile.
  const q = await make(DayLogger, SETTINGS, {}, p.saved.session);
  q.app = p.app;
  clockAt("14:00");
  await q.resume();
  clockAt("14:15");
  await q.stop();
  assert.match(q.app.text("2026-12-26.md"), /13:00-13:20 · 20m · \*\*Meeting\*\*\n- 14:00-14:15 · 15m · \*\*Meeting\*\*\n/);
  assert.equal(obsidian.notices.at(-1), "⏹ Meeting: 35 min");
});

test("the purpose is written on the line, with your notes, and survives a restart", async () => {
  const p = await make(DayLogger);
  clockAt("15:00");
  await p.start({ title: "Call", why: "Agree on dates", details: "ask Ravi", target: null, saveTo: "both", startedAt: new Date(), remind: 0 });
  assert.match(p.app.text("2026-12-26.md"), /- 15:00 · ▶ running · \*\*Call\*\*\n\t- Why: Agree on dates\n\t- Details: ask Ravi\n/);
  const q = await make(DayLogger, SETTINGS, {}, p.saved.session);
  q.app = p.app;
  clockAt("15:10");
  await q.stop(undefined, new Date(), "Set for May");
  assert.match(q.app.text("2026-12-26.md"), /- 15:00-15:10 · 10m · \*\*Call\*\*\n\t- Why: Agree on dates\n\t- Details: ask Ravi\n\t- Result: Set for May\n/);
});

test("a corrected start moves the line to its place; your own words on a running line stay", async () => {
  const p = await make(DayLogger);
  clockAt("13:00");
  await p.start({ title: "Call", details: "", target: null, saveTo: "both", startedAt: new Date(), remind: 0 });
  await p.log({ kind: "activity", text: "Tea", at: at("12:50"), until: null, target: null, saveTo: "both" });
  await p.correct({ title: "Long call", startedAt: at("12:40"), remind: 0 });
  const lines = (): string[] => p.app.text("2026-12-26.md").split("\n").filter((l: string) => l.startsWith("- "));
  assert.deepEqual(lines(), ["- 07:00 Woke up", "- 12:40 · ▶ running · **Long call**", "- 12:50 · **Tea**"]);
  const file = p.app.vault.getAbstractFileByPath("2026-12-26.md");
  file.data = file.data.replace("**Long call**", "**Long call with Ravi** about the plan\n\t- He was late");
  clockAt("13:10");
  await p.stop(at("12:40"), at("13:10"), "Fixed");
  assert.deepEqual(lines(), ["- 07:00 Woke up", "- 12:40-13:10 · 30m · **Long call with Ravi** about the plan", "- 12:50 · **Tea**"]);
  assert.match(p.app.text("2026-12-26.md"), /about the plan\n\t- He was late\n\t- Result: Fixed\n- 12:50/);
});

const hub = (over: object = {}): any => {
  const seen: any[] = [];
  const api = { version: 1, running: () => null, pause: async () => {}, resume: async () => {}, stop: async () => {}, openTasks: () => [], addTask: async (t: string) => void seen.push(["task", t]), addTime: async (t: any) => (seen.push(t), true), ...over };
  return { seen, plugins: { "yukti": { api } } };
};

test("with Yukti: each stretch is counted once, on the right task", async () => {
  const h = hub();
  const p = await make(DayLogger, SETTINGS, h.plugins);
  clockAt("13:00");
  await p.start({ title: "Write", details: "", target: own("T/Report.md"), saveTo: "both", startedAt: new Date(), remind: 0 });
  clockAt("13:20");
  await p.pause();
  await p.resume();
  clockAt("13:30");
  await p.switchTask(own("T/Second.md"));
  clockAt("13:45");
  await p.stop();
  assert.deepEqual(h.seen.map((t: any) => [t.task.title, t.minutes, t.start.slice(11)]), [["Report", 20, "13:00"], ["Report", 10, "13:20"], ["Second", 15, "13:30"]]);
  await p.log({ kind: "activity", text: "Paid", at: at("11:00"), until: at("11:10"), target: { path: "T/Second.md", title: "Pay", own: false }, saveTo: "both" });
  assert.deepEqual([h.seen.at(-1).task.title, h.seen.at(-1).minutes], ["Pay", 10]);
  // A checkbox's note gets no log of its own.
  assert.equal(p.app.text("T/Second.md").includes("Paid"), false);
  assert.match(p.app.text("2026-12-26.md"), /11:00-11:10 · 10m · \*\*Paid\*\* \(\[\[Second\]\]\)/);
  // Yukti writes newest first, but the note's own order is kept: this list had only one line, so newest first.
  assert.match(p.app.text("T/Report.md"), /## Time log\n- 2026-12-26 13:20/);
  const off = hub();
  const q = await make(DayLogger, { ...SETTINGS, countInTask: false }, off.plugins);
  await q.log({ kind: "activity", text: "x", at: at("11:00"), until: at("11:10"), target: own("T/Second.md"), saveTo: "both" });
  assert.deepEqual(off.seen, []);
});

test("one timer at a time: asks, pauses the other, and Cancel starts nothing", async () => {
  let paused = false;
  const h = hub({ running: () => ({ label: "Solve paper", paused }), pause: async () => void (paused = true) });
  const p = await make(DayLogger, SETTINGS, h.plugins);
  const go = p.start({ title: "Call", details: "", target: null, saveTo: "both", startedAt: new Date(), remind: 0 });
  obsidian.Modal.last.close();
  await assert.rejects(go);
  assert.equal(p.session, null);
  const again = p.start({ title: "Call", details: "", target: null, saveTo: "both", startedAt: new Date(), remind: 0 });
  obsidian.Modal.last.answer = "pause";
  obsidian.Modal.last.close();
  await again;
  assert.deepEqual([paused, p.session.title], [true, "Call"]);
  // An older or missing Yukti changes nothing.
  const alone = await make(DayLogger, SETTINGS, { "yukti": {} });
  await alone.start({ title: "Call", details: "", target: null, saveTo: "both", startedAt: new Date(), remind: 0 });
  assert.equal(alone.session.title, "Call");
});

test("a 1.4.1 settings file keeps every choice; junk falls back", () => {
  const old = { dailyHeading: "## ☀️ Karma: Log", saveTo: "task", mobileTimer: false, timeStyle: "plain", lastTaskPath: "a.md", customFormat: "" };
  const s = parseData({ settings: old, session: null }).settings;
  assert.deepEqual([s.dailyHeading, s.saveTo, s.bannerPhone, s.bannerComputer, s.lastTaskPath], ["## ☀️ Karma: Log", "task", "off", "top", "a.md"]);
  const junk = parseData({ settings: { places: 5, remind: "x", timeStyle: "toString" }, session: { title: 4 } });
  assert.deepEqual([junk.session, junk.settings.remind, junk.settings.saveTo], [null, 10, "both"]);
  // The old default moves to 10 minutes once; what you chose stays, "no reminder" too.
  const remind = (settings: object): number => parseData({ settings, session: null }).settings.remind;
  assert.deepEqual([remind({ remind: 45 }), remind({ remind: 45, remindVersion: 2 }), remind({ remind: 25 }), remind({ remind: 0 })], [10, 45, 25, 0]);
  assert.deepEqual(parseData(JSON.parse(JSON.stringify(parseData(null)))), parseData(null));
});

test("the word focus belongs to Yukti: no command here says it, and old hotkeys still work", async () => {
  const p = await make(DayLogger);
  assert.deepEqual(p.commands.filter((c: any) => /focus/i.test(c.name)), []);
  const ids = p.commands.map((c: any) => c.id);
  const before = (await make(Old)).commands.map((c: any) => c.id);
  assert.deepEqual(before.filter((x: string) => !ids.includes(x)), []);
});

test("lines without a running line are simply added in order", () => {
  const f = { heading: "## Log", running: "- 10:00 ▶ gone", done: "- 10:00-10:30 · 30m · **A**", start: "10:00", lead: "10:00-10:30 · 30m · ", order: "oldest" as const };
  assert.equal(finishLine("## Log\r\n- 09:00 x\r\n- 11:00 y\r\n", f), "## Log\r\n- 09:00 x\r\n- 10:00-10:30 · 30m · **A**\r\n- 11:00 y\r\n");
  assert.equal(formatLine({ time: "10:00", text: "A", minutes: null }), "- 10:00 · **A**");
  // Started by 2.8 in its own style, reworded by you, stopped by 2.9.
  const old = { ...f, running: "- `10:00` ▶ **A** _running_ — Why: x" };
  assert.equal(finishLine("## Log\n- `10:00` ▶ **A, long** _running_ — Why: x\n", old), "## Log\n- 10:00-10:30 · 30m · **A, long** — Why: x\n");
});

test("the bar's place: an old default moves to the top, a real choice stays", () => {
  const at = (place: unknown, version?: unknown, chosen?: unknown): string => computerPlace({ place, version, chosen }, "top");
  assert.deepEqual([at("pill", undefined, true), at("pill"), at("top", undefined, true), at("bottom"), at(undefined)], ["top", "top", "top", "top", "top"]);
  assert.deepEqual([at("off"), at("bottom", undefined, true), at("pill", 2), at("bottom", 2), at("off", 2)], ["off", "bottom", "pill", "bottom", "off"]);
});

test("with [mins:: N] on, finished lines carry the minutes and running ones don't", async () => {
  const b = await make(DayLogger, { ...SETTINGS, minsField: true });
  clockAt("13:00");
  await b.start({ title: "Write", why: "", details: "", target: own("T/Report.md"), saveTo: "both", startedAt: new Date(), endsAt: null, remind: 0 });
  assert.equal(/mins::/.test(b.app.text("2026-12-26.md")), false);
  clockAt("13:45");
  await b.stop();
  assert.match(b.app.text("2026-12-26.md"), /- 13:00-13:45 \[mins:: 45\] \*\*Write\*\* \(\[\[Report\]\]\)/);
  assert.match(b.app.text("T/Report.md"), /- 2026-12-26 13:00-13:45 \[mins:: 45\] \*\*Write\*\*/);
});
