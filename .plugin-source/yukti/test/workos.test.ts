// A Work OS vault: its status words, routine headings, link-only lines and minutes, read and written by the real index and writer.
// @ts-expect-error node types aren't installed; the plugin itself never uses node.
import test from "node:test";
// @ts-expect-error same reason.
import assert from "node:assert/strict";
import { front, makeApp } from "./obsidian";
import { TaskIndex } from "../src/index";
import { TaskWriter } from "../src/writer";
import { needsWorkOsSetup, parseSettings, workOsSettings } from "../src/settings";
import { changeDaily, changeTask, dailyLine, taskLine, type Entry } from "../src/note-log";
import { RitualNotes } from "../src/ritual-note";
import { OneClock } from "../../shared/one-clock";
import { WorkOsClock, workOsFiles, workOsVault } from "../../shared/work-os";

const TASK = "---\ntype: task\nstatus: waiting\nproject: \"No project\"\ncreated: 2026-01-05\ndue: 2026-01-10\npriority:\nest_mins: 90\nactual_mins: 30\n---\n# Renew pass\n\n## 3 Plan\n- [ ] Ask the office\n\n## Time Log\n";
const FILES = {
  "03_Projects/Projects_Index.md": "# Projects Index\n- [ ] not a project\n",
  "03_Projects/Recurring_Work.md": "---\ntype: recurring\n---\n# Recurring\n",
  "03_Projects/Offsite/Offsite.md": "---\ntype: project\nstatus: active\n---\n# Offsite\n\n## Done means\n- [ ] \n\n## Tasks\n- [ ] [[Renew_pass]]\n- [ ] Book a room\n",
  "03_Projects/Offsite/Offsite_Learning.md": "---\ntype: project-learning\n---\n- [ ] practise\n",
  "04_Tasks/Tasks.md": "---\ntype: tasks\n---\n# Tasks\n\n## Now (max 3)\n- [ ] \n\n## Next (this week)\n- [ ] Order chairs\n",
  "04_Tasks/Renew_pass.md": TASK,
  "02_Journal/Daily/2026-12-26.md": "# 2026-12-26\n\n## Top 3\n- [ ] Send the plan\n\n## Shutdown\n- [ ] Inbox cleared\n",
};
const RAW = { noteVocab: "workos", projectsFolder: "03_Projects", tasksFolder: "04_Tasks", inboxFile: "04_Tasks/Tasks.md", inboxHeading: "## Next (this week)", ignoreHeadings: ["## Shutdown"], ignoreNoteTypes: ["Project-learning"], fieldFormat: "emoji" };
async function open(raw: object = RAW, files: Record<string, string> = FILES, plugins: Record<string, unknown> = {}): Promise<{ app: any; index: TaskIndex; writer: TaskWriter }> {
  const app = makeApp(files, plugins);
  const s = parseSettings(raw);
  const index = new TaskIndex(app, () => s);
  await index.rebuild();
  return { app, index, writer: new TaskWriter(app, () => s) };
}
const titles = (i: TaskIndex): string[] => i.tasks().map((t) => t.title).sort();
const renew = (i: TaskIndex): any => i.tasks().find((t) => t.kind === "note");

test("only real tasks and projects are listed", async () => {
  const { index } = await open();
  assert.deepEqual(titles(index), ["Book a room", "Order chairs", "Renew_pass", "Send the plan", "not a project"].sort());
  assert.deepEqual(index.projects().map((p) => p.name), ["Offsite"]);
  assert.equal(renew(index).project, null);
  assert.deepEqual([renew(index).status, renew(index).estMinutes, renew(index).spentMinutes], ["open", 90, 30]);
});

test("without the Work OS setting nothing changes for other vaults", async () => {
  const { index } = await open({ projectsFolder: "03_Projects", tasksFolder: "04_Tasks" });
  assert.equal(titles(index).includes("Inbox cleared"), true);
  assert.equal(titles(index).includes("[[Renew_pass]]") || index.tasks().filter((t) => /Renew_pass/.test(t.title)).length === 2, true);
  assert.equal(index.projects().length, 3);
});

test("a task note keeps Work OS's own words and numbers, and undo restores them", async () => {
  const { app, index, writer } = await open();
  const undo = await writer.apply(renew(index), { status: "doing", addSpent: 15, estMinutes: 120 });
  let fm = front(app.text("04_Tasks/Renew_pass.md"))!;
  assert.deepEqual([fm["status"], fm["actual_mins"], fm["est_mins"], "spent" in fm, "estimate" in fm], ["doing", 45, 120, false, false]);
  await undo!();
  fm = front(app.text("04_Tasks/Renew_pass.md"))!;
  assert.deepEqual([fm["status"], fm["actual_mins"], fm["est_mins"]], ["waiting", 30, 90]);
  await writer.apply(renew(index), { status: "done" });
  fm = front(app.text("04_Tasks/Renew_pass.md"))!;
  assert.equal(fm["status"], "done");
  assert.match(String(fm["done"]), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal("completedDate" in fm, false);
});

test("new tasks and projects are made the Work OS way", async () => {
  const { app, index, writer } = await open();
  const f = await writer.addTaskNote({ text: "Call the supplier", priority: "high", project: "Offsite", deadline: "2026-12-30", scheduled: null, kind: "note" }, "03_Projects/Offsite");
  assert.equal(f.path, "03_Projects/Offsite/Tasks/Call_the_supplier.md");
  const fm = front(app.text(f.path))!;
  assert.deepEqual([fm["status"], fm["project"], fm["priority"], fm["due"]], ["todo", "Offsite", "high", "2026-12-30"]);
  assert.match(app.text("03_Projects/Offsite/Offsite.md"), /- \[ \] Book a room\n- \[ \] \[\[Call_the_supplier\]\]/);
  const loose = await writer.addTaskNote({ text: "Pay rent", priority: "none", project: null, deadline: null, scheduled: null, kind: "note" }, null);
  assert.equal(loose.path, "04_Tasks/Pay_rent.md");
  assert.match(app.text("04_Tasks/Tasks.md"), /- \[ \] Order chairs\n- \[ \] \[\[Pay_rent\]\]/);
  await index.rebuild();
  assert.equal(index.tasks().filter((t) => /Pay_rent|supplier/.test(t.title)).length, 2);
  assert.equal((await writer.createProject({ name: "Team day", doneWhen: "it happened", firstTodo: "Pick a date" })).path, "03_Projects/Team_day/Team_day.md");
});

test("Work OS makes the files only when it uses the same folders", () => {
  const api = { version: 1, current: () => null, start: async () => {}, stop: async () => {}, finish: async () => true };
  const at = (projects: string): any => makeApp({}, { "work-os-logger": { api, store: { settings: { folders: { projects, tasks: "04_Tasks" } } } } });
  assert.notEqual(workOsFiles(at("03_Projects"), "03_Projects", "04_Tasks"), null);
  assert.equal(workOsFiles(at("03_Work/Projects"), "03_Projects", "04_Tasks"), null);
  assert.equal(workOsFiles(makeApp({}), "03_Projects", "04_Tasks"), null);
});

test("a first start in a Work OS vault fits it, skips folders that aren't there, and never overrides your choices", () => {
  const api = { version: 1, current: () => null, start: async () => {}, stop: async () => {}, finish: async () => true };
  const app = makeApp({ ...FILES, "90_Templates/Daily.md": "" }, { "work-os-logger": { api, store: { settings: { logHeading: "## Time Log", folders: { projects: "03_Projects", tasks: "03_Work", templates: "90_Templates" } } } } });
  const v = workOsVault(app)!;
  assert.deepEqual(v, { projects: "03_Projects", tasks: "", others: ["90_Templates"], logHeading: "## Time Log" });
  const s = workOsSettings(v, null);
  assert.deepEqual([s.noteVocab, s.projectsFolder, s.tasksFolder, s.dailyHeading, s.minsField], ["workos", "03_Projects", "", "## Time Log", true]);
  const old = { noteVocab: "workos", fieldFormat: "dataview", projectsFolder: "P" };
  assert.equal(needsWorkOsSetup(old), true);
  assert.deepEqual([workOsSettings(v, old).fieldFormat, workOsSettings(v, old).projectsFolder], ["dataview", "P"]);
  assert.equal(needsWorkOsSetup(s), false);
  assert.equal(needsWorkOsSetup({ projectsFolder: "P" }), false);
  assert.equal(workOsVault(makeApp({})), null);
});

test("a ritual's note is made at once, beside the day log, and only once", async () => {
  const app = makeApp({ "09_Compass/Practice.md": "", "01_Journal/Day Log.md": "" });
  const make = (raw: object): RitualNotes => new RitualNotes({ app, settings: parseSettings(raw), practice: { find: () => null, put: () => {} } } as any);
  const p: any = { name: "Morning sadhana", why: "calm" };
  const notes = make({ dayLogFile: "01_Journal/Day Log.md", ritualFolder: "" });
  await notes.make(p);
  assert.match(app.text("01_Journal/Morning sadhana.md"), /^---\ntype: routine\n[\s\S]*\*\*Why:\*\* calm\n[\s\S]*## Notes\n$/);
  await notes.make(p);
  // Moved to another folder by hand: still the same note.
  await make({ dayLogFile: "01_Journal/Day Log.md", ritualFolder: "Rituals" }).make(p);
  assert.equal(app.paths().length, 3);
  await make({ ritualFolder: "Rituals" }).make({ ...p, name: "Walk" });
  assert.equal(app.paths().includes("Rituals/Walk.md"), true);
});

const entry = (over: Partial<Entry> = {}): Entry => ({ start: "2026-12-26 11:20", end: "2026-12-26 12:05", minutes: 45, what: "Step 1", title: "Goals", link: "[[Goals]]", kind: "note", mins: true, ...over });
test("minutes are written where Work OS counts them, corrected with the line, and never on a running one", () => {
  const live = entry({ end: null, minutes: 0 });
  assert.equal(dailyLine(live), dailyLine({ ...live, mins: false }));
  assert.equal(dailyLine(entry()), "- 11:20-12:05 [mins:: 45] [[Goals]] › **Step 1** _45 min_");
  assert.equal(taskLine(entry()), "- 2026-12-26 11:20 → 12:05 · 45m [mins:: 45] · Step 1");
  const longer = entry({ end: "2026-12-26 12:15", minutes: 55 });
  assert.equal(changeDaily(dailyLine(live), live, entry()).text, dailyLine(entry()));
  assert.equal(changeDaily(dailyLine(entry()), entry(), longer).text, dailyLine(longer));
  assert.equal(changeTask(taskLine(live), live, entry()).text, taskLine(entry()));
  assert.equal(changeTask(taskLine(entry()), entry(), { ...longer, what: "Step 2" }).text, taskLine({ ...longer, what: "Step 2" }));
  assert.equal(changeDaily(dailyLine(entry()), entry(), null).text, "");
  // The setting was switched on or off in between.
  assert.equal(changeTask(taskLine(entry({ mins: false })), entry(), longer).text, taskLine(longer));
  assert.equal(changeDaily(dailyLine(entry()), entry({ mins: false }), { ...longer, mins: false }).text, dailyLine({ ...longer, mins: false }));
  // Work OS Logger's own patterns.
  assert.equal(/^\s*- \d\d:\d\d-\d\d:\d\d \[mins:: (\d+)\]\s*(.*)$/.exec(dailyLine(entry()))?.[1], "45");
  assert.equal(/^\s*- .*\[mins:: (\d+)\]/.exec(taskLine(entry()))?.[1], "45");
});

test("Work OS's timer can be paused and brought back, and an idle one is never in the way", async () => {
  let on: any = { path: "04_Tasks/Renew_pass.md", title: "Renew_pass", label: "call" };
  const calls: string[] = [];
  const api = { version: 1, current: () => on, start: async (p: string, l: string) => { calls.push(`start ${p} ${l}`); on = { path: p, title: "x", label: l }; }, stop: async () => { calls.push("stop"); on = null; }, finish: async () => true };
  const app = makeApp({}, { "work-os-logger": { api } });
  const clock = new WorkOsClock(app);
  assert.deepEqual(clock.running(), { label: "Renew_pass: call", paused: false });
  await clock.pause();
  assert.deepEqual(clock.running(), { label: "Renew_pass: call", paused: true });
  assert.equal(await new OneClock(app, () => [null, clock], () => true).clear("Other"), true);
  await clock.resume();
  assert.deepEqual(calls, ["stop", "start 04_Tasks/Renew_pass.md call"]);
});

test("a routine has no reminder unless you set one; tasks keep theirs", () => {
  assert.deepEqual([parseSettings({}).routineRemindMinutes, parseSettings({ checkInMinutes: 25 }).routineRemindMinutes, parseSettings({ routineRemindMinutes: 10 }).routineRemindMinutes], [0, 0, 10]);
  assert.equal(parseSettings({}).checkInMinutes, 25);
});
