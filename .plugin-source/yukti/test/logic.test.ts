// Run with `npm test`. Covers the rules that decide what you see and every rewrite of a line in your notes.
// @ts-expect-error node types aren't installed; the plugin itself never uses node.
import test from "node:test";
// @ts-expect-error same reason.
import assert from "node:assert/strict";
import {
  addDays, deadlineLoad, fits, formatDay, isStale, load, notToday, pace, parseDay, pattern, reviewQueue, similarKey, suggestions, timeLeft, todayTasks, upsertDay, type DayEntry,
} from "../src/insight";
import { addMonths, byDay, checkDay, comingUp, datesPatch, dayWords, monthDays, ritualsOn } from "../src/agenda";
import { cleanListName, type Project, type Task } from "../src/model";
import { activePractices, discipline, isDue, lastDue, turns, ended, focusByDay, focusedMinutes, tally, editPlans, missedDays, oldRecords, percentOf, quotaOf, replacePlan, routineSummary, withoutOldRecords, runNow, yearLines, type Practice } from "../src/practice-log";
import { bookOf, entriesOf, fileNameOf, formatPlan, holdsOldRecords, parseRoutine, timedOf, withOldRecords, withPlans } from "../src/routine-file";
import { appendFocus, belongs, cleanName, withoutRoutines, diary, formatFocus, isWritten, nameOf, parseFocusLog, replaceFocus, shortDate, stampMs, whatOf, type FocusSession } from "../src/diary";
import { describeSchedule, fallsOn, formatSchedule, parseSchedule, type Schedule } from "../src/schedule";
import { applyPatch, cleanTitle, inlineField, formatTaskTime, isBlankTask, parseClock, parseDays, noteValueToStatus, symbolToStatus } from "../src/parse";

import { lastTime, nextTime, normalizeTime, readSpan, duration } from "../../shared/clock";
import { findHeading, insertUnderHeading } from "../../shared/sections";
import { changeDaily, changeTask, dailyLine, dropTimed, finishedLine, joinSaid, retitle, routineLines, splitSaid, removeFinished, sortTimes, taskLine, tickInNote, tickRitual, withDayNote, withRoutineSummary, withSummary, withoutTimeBlock, type Entry } from "../src/note-log";
import { strong } from "../../shared/day-line";
import { ROUTINE_TEMPLATE, lastAnswer, withLesson, withTemplate } from "../src/skill";
import { activeStep, openSteps } from "../src/model";

const TODAY = "2026-12-25";
let n = 0;
const task = (over: Partial<Omit<Task, "kind">> = {}): Task => ({
  kind: "note", id: `t${++n}`, path: `n${n}.md`, title: `Task ${n}`, status: "open", priority: "none", due: null, scheduled: null, estMinutes: null, estDays: null, spentMinutes: null,
  project: null, list: null, why: null, completedOn: null, subtasks: [], sourceName: "n", mtime: 0, bornOn: TODAY, ...over,
});

test("blank template slots aren't tasks", () => {
  for (const l of ["- [ ] ", "- [ ]  ", "1. [ ] ", "- [ ] #apply ", "- [ ] [[ ]]", "> - [ ] ", "- [ ] [due:: 2026-12-25]"]) assert.equal(isBlankTask(l), true, l);
  for (const l of ["- [ ] Call bank", "- [ ] [[Exam]]", "- [ ] స్థలాన్ని", "- [ ] #apply read", "- [ ] 5"]) assert.equal(isBlankTask(l), false, l);
});

test("someday has its own mark", () => {
  assert.equal(symbolToStatus("?"), "someday");
  assert.equal(noteValueToStatus("someday"), "someday");
  assert.equal(noteValueToStatus("waiting"), "open");
});

test("a patch rewrites only what it names", () => {
  const p = (l: string, x: Parameters<typeof applyPatch>[1], f: "dataview" | "emoji" = "dataview"): string => applyPatch(l, x, TODAY, f);
  assert.equal(p("\t- [ ] Call [[Ravi]] [priority:: high]", { status: "now" }), "\t- [!] Call [[Ravi]] [priority:: high]");
  assert.equal(p("- [ ] A [due:: 2027-02-07] b", { scheduled: "2026-12-26" }), "- [ ] A [due:: 2027-02-07] b [scheduled:: 2026-12-26]");
  assert.equal(p("- [ ] A 📅 2027-02-07 ⏳ 2026-01-01", { scheduled: null }), "- [ ] A 📅 2027-02-07");
  assert.equal(p("- [ ] A", { scheduled: "2026-12-26" }, "emoji"), "- [ ] A ⏳ 2026-12-26");
  assert.equal(p("- [ ] A [est:: 45m]", { estMinutes: 90 }), "- [ ] A [est:: 1h30m]");
  assert.equal(p("- [/] A [spent:: 50m] ^id1", { addSpent: 25, status: "done" }), "- [x] A [spent:: 1h15m] [completion:: 2026-12-25] ^id1");
  assert.equal(p("- [ ] A [project:: [[Exam prep]]]", { scheduled: "2026-12-26" }), "- [ ] A [project:: [[Exam prep]]] [scheduled:: 2026-12-26]");
});

test("moving to a list and back leaves no trace", () => {
  const p = (l: string, x: Parameters<typeof applyPatch>[1]): string => applyPatch(l, x, TODAY, "dataview");
  const moved = p("- [ ] Ask Ravi [priority:: high]", { status: "someday", list: "Waiting for someone" });
  assert.equal(moved, "- [?] Ask Ravi [priority:: high] [list:: Waiting for someone]");
  assert.equal(p(moved, { status: "someday", list: "Ideas" }), "- [?] Ask Ravi [priority:: high] [list:: Ideas]");
  assert.equal(p(moved, { status: "someday", list: null }), "- [?] Ask Ravi [priority:: high]");
  assert.equal(p(moved, { status: "open" }), "- [ ] Ask Ravi [priority:: high]");
  assert.equal(p(moved, { estMinutes: 30 }), "- [?] Ask Ravi [priority:: high] [list:: Waiting for someone] [est:: 30m]");
  assert.equal(cleanListName(" [Buy]: soon\n"), "Buy soon");
});

test("the purpose is kept once, safely, and survives finishing", () => {
  const a = applyPatch("- [/] Send paper [why:: old] [est:: 1h]", { why: "A promise [I] made" }, TODAY, "dataview");
  assert.equal(a, "- [/] Send paper [est:: 1h] [why:: A promise I made]");
  assert.equal(applyPatch(a, { status: "done" }, TODAY, "dataview"), "- [x] Send paper [est:: 1h] [why:: A promise I made] [completion:: 2026-12-25]");
});

test("discipline counts promises, not mood", () => {
  const p: Practice = { name: "Sing", kind: "Expression", minutes: 10, from: "2026-12-21", to: "2027-01-19", goal: 24, schedule: { kind: "daily" }, why: "x" };
  const book = { practices: [p], sessions: [{ date: "2026-12-21", name: "Sing", minutes: 5 }, { date: "2026-12-22", name: "Sing", minutes: 9 }, { date: "2026-12-22", name: "Other", minutes: 9 }] };
  const plans: DayEntry[] = [{ date: "2026-12-24", done: 2, slipped: ["too big"], correction: "", focus: 50 }, { date: "2026-11-01", done: 9, slipped: [], correction: "", focus: 0 }];
  assert.deepEqual(discipline(book, plans, "2026-12-24", 14), { kept: 4, promised: 7, percent: 57 });
  assert.equal(discipline({ practices: [], sessions: [] }, [], TODAY, 14).percent, null);
});

test("focus minutes: old day lines still read, new ones round-trip, totals add rituals", () => {
  const old = "- 2026-12-24 [done:: 1] [slipped:: ] [correction:: x]";
  assert.equal(parseDay(old)?.focus, 0);
  const e: DayEntry = { date: "2026-12-24", done: 1, slipped: [], correction: "x", focus: 45 };
  assert.deepEqual(parseDay(formatDay(e)), e);
  assert.equal(formatDay({ ...e, focus: 0 }), old);
  const book = { practices: [], sessions: [{ date: "2026-12-24", name: "Japa", minutes: 15 }, { date: "2026-12-10", name: "Japa", minutes: 99 }] };
  assert.equal(focusedMinutes(book, [e], "2026-12-19", TODAY), 60);
  // Added up from the Focus Log; a day from before it keeps its old total, and no day is counted twice.
  const s = (start: string, minutes: number, ritual = false): FocusSession => ({ start, end: start, minutes, name: "x", ritual, note: null });
  assert.deepEqual(focusByDay([s("2026-12-24 09:00", 20), s("2026-12-24 23:50", 30), s("2026-12-25 07:00", 9, true)], [e, { ...e, date: "2026-12-20", focus: 70 }]), [{ date: "2026-12-24", focus: 50 }, { date: "2026-12-20", focus: 70 }]);
});

test("time in days: read, written, and only one day's worth counts today", () => {
  assert.deepEqual(["3d", "1 day", "1.5 days", "2w", "2h", "45", null].map(parseDays), [3, 1, 1.5, 14, null, null, null]);
  assert.equal(applyPatch("- [ ] A [est:: 2h] b", { estDays: 3 }, TODAY, "dataview"), "- [ ] A b [est:: 3d]");
  assert.equal(applyPatch("- [ ] A [est:: 3d]", { estMinutes: 45 }, TODAY, "dataview"), "- [ ] A [est:: 45m]");
  assert.equal(applyPatch("- [ ] A [est:: 3d]", { estMinutes: null }, TODAY, "dataview"), "- [ ] A");
  const big = task({ estDays: 3, estMinutes: 360 });
  assert.equal(formatTaskTime(big), "3 days");
  const p = { ratio: 1.5, samples: 0, measured: false };
  assert.equal(load([big], p, 120).likely, 120);
  assert.equal(load([big], p).likely, 540);
});

test("the time field reads hhmm, hh:mm and minutes, and refuses nonsense", () => {
  assert.deepEqual(["0130", "130", "1:30", "01:30", "45", "90", "1h 30m", "2h", "0015", "1000"].map(parseClock), [90, 90, 90, 90, 45, 90, 90, 120, 15, 600]);
  assert.deepEqual(["", "0", "0000", "00:00", "175", "1:75", "abc", "-5", "12345"].slice(0, 8).map(parseClock), [null, null, null, null, null, null, null, null]);
});

test("old tasks go stale; a date restarts the clock; started work never does", () => {
  assert.equal(isStale(task({ bornOn: "2026-12-11" }), TODAY, 14), false);
  assert.equal(isStale(task({ bornOn: "2026-12-10" }), TODAY, 14), true);
  assert.equal(isStale(task({ bornOn: "2026-08-01", due: "2027-01-01" }), TODAY, 14), false);
  assert.equal(isStale(task({ bornOn: "2026-08-01", due: "2026-08-02" }), TODAY, 14), true);
  assert.equal(isStale(task({ bornOn: "2026-08-01", status: "doing" }), TODAY, 14), false);
});

test("today, suggestions and review never overlap", () => {
  const all = [
    task({ status: "doing" }), task({ status: "now" }), task({ due: TODAY }), task({ due: "2026-12-20" }),
    task({ due: "2026-12-28" }), task(), task({ bornOn: "2026-08-01" }), task({ status: "someday" }), task({ status: "done" }),
  ];
  const a = todayTasks(all, TODAY, 14), b = suggestions(all, TODAY, 14, 99), c = reviewQueue(all, TODAY, 14);
  assert.deepEqual([a.length, b.length, c.length], [4, 2, 1]);
  assert.equal(new Set([...a, ...b, ...c].map((t) => t.id)).size, 7);
  assert.equal(b[0]?.due, "2026-12-28");
});

test("a pile of old In-progress tasks can't hide what was picked", () => {
  const pile = [1, 2, 3, 4].map(() => task({ status: "doing", priority: "high" }));
  const focused = task({ status: "doing", why: "x" }), picked = task({ status: "now" }), due = task({ due: TODAY });
  assert.deepEqual(todayTasks([...pile, due, picked, focused], TODAY, 14).slice(0, 3).map((t) => t.id), [focused.id, picked.id, due.id]);
});

test("a task added for today comes before old Do now tasks", () => {
  const old = [1, 2, 3].map(() => task({ status: "now", priority: "high" }));
  const focused = task({ status: "doing", why: "x" }), added = task({ scheduled: TODAY });
  assert.deepEqual(todayTasks([...old, added, focused], TODAY, 14).slice(0, 2).map((t) => t.id), [focused.id, added.id]);
});

test("planning a day never touches the deadline", () => {
  const gate = task({ due: "2027-02-07", scheduled: TODAY });
  assert.deepEqual(todayTasks([gate], TODAY, 14), [gate]);
  assert.deepEqual(notToday(gate, TODAY), { status: "open", scheduled: null });
  const late = task({ due: "2026-12-20" });
  assert.deepEqual(notToday(late, TODAY), { status: "open", scheduled: "2026-12-26" });
  assert.equal(todayTasks([{ ...late, scheduled: "2026-12-26" }], TODAY, 14).length, 0);
  assert.equal(suggestions([task({ scheduled: "2027-01-01" })], TODAY, 14, 5).length, 0);
});

test("the calendar shows a task on its planned day and on its deadline", () => {
  const both = task({ scheduled: "2026-12-28", due: "2027-01-05" }), same = task({ scheduled: "2026-12-28", due: "2026-12-28" });
  const old = task({ due: "2026-12-01" }), done = task({ status: "done", due: "2026-12-28" }), none = task({ status: "now" });
  const days = byDay([both, same, old, done, none]);
  assert.deepEqual([...days.entries()].map(([d, i]) => [d, i.map((x) => x.kind)]), [["2026-12-28", ["due", "do"]], ["2027-01-05", ["due"]], ["2026-12-01", ["due"]]]);
  const up = comingUp(days, TODAY, 2);
  assert.deepEqual([up.days.map((d) => d.day), up.more], [["2026-12-28"], 1]);
  assert.match(dayWords(days.get("2026-12-28") ?? []), /^2 things\. Deadline: .+\. Planned: .+/);
});

test("a month is whole weeks, and goals and projects show on their last day", () => {
  const dec = monthDays("2026-12-26", 1);
  assert.deepEqual([dec.length, dec[0], dec[34]], [35, "2026-11-30", "2027-01-03"]);
  assert.equal(monthDays("2026-08-10", 1).length, 42);
  assert.deepEqual([addMonths("2027-01-31", 1), addMonths("2026-12-26", 1), addMonths("2027-01-05", -1)], ["2027-02-28", "2027-01-26", "2026-12-05"]);
  const note = task({ kind: "note", path: "P/A.md", due: "2027-01-05" });
  const pr = (name: string, parked = false): Project => ({ name, notePath: `P/${name}.md`, deadline: "2027-01-05", parked, tasks: [] });
  const days = byDay([note], [{ title: "AIR 1", path: "G.md", deadline: "2027-01-05" }], [pr("A"), pr("B"), pr("C", true)]);
  assert.deepEqual(days.get("2027-01-05")?.map((i) => [i.kind, i.title]), [["goal", "AIR 1"], ["project", "B"], ["due", note.title]]);
});

test("a calendar day lists the rituals that fall on it and aren't done yet", () => {
  const pr = (name: string, schedule: Schedule): Practice => ({ name, minutes: 5, from: "2026-12-01", to: "9999-12-31", goal: 24, schedule, why: "" });
  const book = { practices: [pr("Daily", { kind: "daily" }), pr("Friday", { kind: "week", days: [5] })], sessions: [{ date: TODAY, name: "Daily", minutes: 5 }] };
  const names = (day: string, today = TODAY): string[] => ritualsOn(book, day, today).map((p) => p.name);
  assert.deepEqual([names(TODAY), names("2026-12-26"), names("2027-01-01"), names("2026-11-30")], [["Friday"], ["Daily"], ["Daily", "Friday"], []]);
  // Late still counts, but only on today.
  assert.deepEqual(names("2026-12-26", "2026-12-26"), ["Daily", "Friday"]);
  assert.equal(describeSchedule({ kind: "week", days: [0, 1, 2, 3, 4, 5, 6] }), "a day");
});

/** A routine's note with this plan and these days ticked. */
const noteOf = (p: Practice, minutes: number, ...dates: string[]): string =>
  dates.reduce((t, d) => tickInNote(t, "## Time log", d, "", minutes), withPlans(`---\ntype: routine\n---\n\n# ${p.name}\n\n**Why:** ${p.why}\n\n## Notes\n`, [p]));
const read = (text: string, file: string) => {
  const f = parseRoutine(text, file);
  assert.ok(f);
  return f;
};

test("a plan line reads back as written, and one that can't be read is told, not guessed", () => {
  const p = (over: Partial<Practice> = {}): Practice => ({ name: "Walk", minutes: 10, from: "2026-12-26", to: "2027-12-25", goal: 42, schedule: { kind: "week", days: [6] }, why: "calm", ...over });
  assert.equal(formatPlan(p()), "**Plan:** 10m · Sat · 2026-12-26 → 2027-12-25 · goal 42");
  const ritual = p({ minutes: 65, to: "9999-12-31", goal: 24, schedule: { kind: "daily" } });
  assert.equal(formatPlan(ritual), "**Plan:** 1h 5m · every day · 2026-12-26 → no end");
  for (const x of [p(), ritual, p({ from: "2026-12-01", to: "2026-12-25", schedule: { kind: "month", day: 31 } })]) assert.deepEqual(read(noteOf(x, 5), "Walk").plans, [x]);
  const note = "---\ntype: routine\n---\n\n# Walk\n\n**Why:** calm\n**Record:** [[Practice]]\n\n## Notes\n";
  const two = withPlans(note, [ritual, p()]);
  assert.equal(two, note.replace("**Record:** [[Practice]]", `${formatPlan(ritual)}\n${formatPlan(p())}`));
  assert.equal(withPlans(two, [p()]), note.replace("**Record:** [[Practice]]", formatPlan(p())));
  assert.equal(withPlans(two, []), note.replace("**Record:** [[Practice]]\n", ""));
  assert.equal(withPlans("# Walk\n\nwords\n", [p()]), `# Walk\n\n${formatPlan(p())}\n\nwords\n`);
  assert.equal(withPlans(note.replaceAll("\n", "\r\n"), [p()]).includes(`calm\r\n${formatPlan(p())}\r\n\r\n`), true);
  for (const bad of ["10m · Satt · 2026-12-26 → no end", "ten · Sat · 2026-12-26 → no end", "0m · Sat · 2026-12-26 → no end"]) {
    const f = read(two.replace(/\*\*Plan:\*\* 10m.*/, `**Plan:** ${bad}`), "Walk");
    assert.deepEqual([f.plans.length, f.unread], [1, bad]);
  }
  // The file's name is the routine's name; the title only adds what a file's name can't hold.
  assert.deepEqual([read(note.replace("# Walk", "# Read/write"), "Read write").name, read(note.replace("# Walk", "# Other"), "Walk").name, fileNameOf("Read/write?")], ["Read/write", "Walk", "Read write"]);
  assert.equal(parseRoutine("# Tea\n- 2026-12-26 ✓ 5m\n", "Tea"), null);
});

test("a year counts due days only: done, missed, and what can still be done", () => {
  const pr = (name: string, schedule: Schedule, from: string, to = "9999-12-31"): Practice => ({ name, minutes: 5, from, to, goal: 1, schedule, why: "" });
  const did = (name: string, ...dates: string[]) => dates.map((date) => ({ date, name, minutes: 5 }));
  const book = {
    practices: [pr("Walk", { kind: "daily" }, "2026-12-20"), pr("Call", { kind: "week", days: [1] }, "2026-12-07"), pr("Sing", { kind: "daily" }, "2025-12-30", "2026-01-02")],
    sessions: [...did("Walk", "2026-12-20", "2026-12-21", "2026-12-23"), ...did("Call", "2026-12-09"), ...did("Sing", "2025-12-31", "2026-01-01"), ...did("Gone", "2026-05-05")],
  };
  const got = yearLines(book, 2026, TODAY).map((l) => [l.name, l.done, l.missed, l.percent, l.best]);
  // Walk: 20-24 are over, today is still open. Call: Monday 7 done late on the 9th, the 14th missed, the 21st open until Monday 28.
  assert.deepEqual(got, [["Walk", 3, 2, 60, 2], ["Call", 1, 1, 50, 1], ["Sing", 1, 1, 50, 1], ["Gone", 0, 0, null, 0]]);
  assert.deepEqual(yearLines(book, 2025, TODAY).map((l) => [l.name, l.done, l.missed]), [["Sing", 1, 1]]);
  // The day after, yesterday's walk is missed.
  assert.equal(yearLines(book, 2026, "2026-12-26")[0]?.missed, 3);
  const [walk, call] = book.practices;
  if (walk && call) assert.deepEqual([runNow(book, walk, TODAY), runNow(book, walk, "2026-12-23"), runNow(book, walk, "2026-12-24"), runNow(book, call, "2026-12-12")], [0, 1, 1, 1]);
  assert.deepEqual([percentOf(364, 1), percentOf(1, 364), percentOf(0, 0), percentOf(312, 53)], [99, 1, null, 85]);
});

test("a day to plan for can't be over, and says when it's after the deadline", () => {
  assert.deepEqual([checkDay("", TODAY, null).message, checkDay("2026-12-24", TODAY, null).ok, checkDay(TODAY, TODAY, null).ok], ["none", false, true]);
  assert.deepEqual(checkDay("2027-01-06", TODAY, "2027-01-05"), { ok: true, message: "late" });
});

test("pace is assumed until measured, then corrects the plan", () => {
  const done = (e: number, s: number): Task => task({ status: "done", estMinutes: e, spentMinutes: s });
  assert.deepEqual(pace([done(30, 60), done(30, 60)]), { ratio: 1.5, samples: 2, measured: false });
  const p = pace([done(30, 60), done(30, 60), done(60, 120)]);
  assert.deepEqual(p, { ratio: 2, samples: 3, measured: true });
  assert.deepEqual(load([task({ estMinutes: 60, spentMinutes: 30 }), task()], p), { planned: 30, likely: 90, unestimated: 1 });
});

test("a deadline becomes hours a week", () => {
  const pr: Project = { name: "P", notePath: null, deadline: "2027-01-08", parked: false, tasks: [task({ estMinutes: 600 }), task({ status: "done", estMinutes: 600 })] };
  const d = deadlineLoad(pr, TODAY, { ratio: 1.5, samples: 0, measured: false });
  assert.equal(d?.daysLeft, 14);
  assert.equal(d?.perWeek, 450);
  assert.equal(deadlineLoad({ ...pr, deadline: null }, TODAY, pace([])), null);
});

test("the same chore worded differently is one group", () => {
  assert.equal(similarKey("Update SLP Tracker "), similarKey("slp tracker update"));
  assert.notEqual(similarKey("Update SLP Tracker"), similarKey("Update Finance Tracker"));
});

test("the day log round-trips, replaces its own day, and finds the pattern", () => {
  const e: DayEntry = { date: TODAY, done: 2, slipped: ["avoided it", "too big"], correction: "Start [hard] one (first)", focus: 0 };
  const parsed = parseDay(formatDay(e));
  assert.deepEqual(parsed, { ...e, correction: "Start hard one first" });
  assert.deepEqual(parseDay(formatDay({ ...e, slipped: [], correction: "" })), { ...e, slipped: [], correction: "" });
  const once = upsertDay("# Log\n\ntext\n", e);
  const twice = upsertDay(once, { ...e, done: 3 });
  assert.equal(once.split("\n").length, twice.split("\n").length);
  assert.match(twice, /done:: 3/);
  const pat = pattern([e, { ...e, date: addDays(TODAY, -3), slipped: ["avoided it"] }, { ...e, date: "2026-01-01" }], TODAY, 14);
  assert.deepEqual([pat.days, pat.slipped, pat.topReason, pat.topCount], [2, 3, "avoided it", 2]);
});

test("practices: log, change, undo, count, stop", () => {
  const p: Practice = { name: "Karrasamu basics", minutes: 15, from: "2026-12-20", to: "2027-01-18", goal: 24, schedule: { kind: "daily" }, why: "Steady body, steady mind" };
  const book = (text: string) => bookOf([read(text, p.name)]);
  const before = noteOf(p, 15, "2026-12-24");
  const t = tickInNote(tickInNote(before, "## Time log", TODAY, "", 15), "## Time log", TODAY, "", 40);
  assert.deepEqual(tally(book(t), p, TODAY), { days: 2, minutes: 55, today: { date: TODAY, name: p.name, minutes: 40 }, missedYesterday: false });
  assert.equal(tickInNote(t, "## Time log", TODAY, "", 0), before);
  assert.equal(tally(book(before), p, "2026-12-26").missedYesterday, true);
  const stop = ended(p, TODAY, false);
  assert.equal(activePractices({ practices: replacePlan([p], p, stop), sessions: [] }, TODAY).length, 0);
  assert.deepEqual(replacePlan(replacePlan([p], p, stop), stop, p), [p]);
  assert.throws(() => replacePlan([stop], p, stop));
});

const focus = (over: Partial<FocusSession>): FocusSession => ({ start: `${TODAY} 10:20`, end: `${TODAY} 11:10`, minutes: 50, name: "Solve paper", ritual: false, note: "Projects/Exam prep/Exam", ...over });

test("a focus line keeps start, end, minutes and note, also past midnight", () => {
  const all = [focus({}), focus({ start: "2026-12-26 23:40", end: "2026-12-27 00:20", minutes: 40, note: null }), focus({ name: "Sadhana", ritual: true, note: null }), focus({ name: "Read · A › b" })];
  assert.deepEqual(parseFocusLog(all.map(formatFocus).join("\r\n")), all);
  assert.equal(formatFocus(focus({})), `- ${TODAY} 10:20 → ${TODAY} 11:10 · 50 min · Solve paper · [[Projects/Exam prep/Exam|Exam]]`);
  assert.equal(parseFocusLog(appendFocus(appendFocus("# Focus Log\n\nText.\n", focus({})), focus({}))).length, 2);
});

test("the diary shows work, rituals and finished tasks once each, in order", () => {
  const book = { practices: [], sessions: [{ date: TODAY, name: "Sadhana", minutes: 20 }, { date: TODAY, name: "Exercise", minutes: 10 }] };
  const done = task({ title: "Solve paper", path: "Projects/Exam prep/Exam.md", status: "done", completedOn: TODAY });
  const call = task({ title: "Call bank", status: "done", completedOn: TODAY });
  const old = task({ title: "Old", status: "done", completedOn: "2020-01-01" });
  const d = diary(TODAY, [focus({}), focus({ start: `${TODAY} 06:10`, end: `${TODAY} 06:30`, minutes: 20, name: "Sadhana", ritual: true, note: null }), focus({ name: "One minute", start: `${TODAY} 21:00`, end: `${TODAY} 21:01`, minutes: 1 }), focus({ start: "2020-01-01 10:00" })], book, [done, call, old]);
  assert.deepEqual(d.rows.map((r) => [r.when, r.minutes, r.name, r.done]), [["06:10–06:30", 20, "Sadhana", false], ["10:20–11:10", 50, "Solve paper", true], ["21:00–21:01", 1, "One minute", false], [null, 10, "Exercise", false], [null, null, "Call bank", true]]);
  assert.equal(d.minutes, 81);
  assert.equal(d.done, 2);
});

test("a session can be corrected or deleted, and only its own line changes", () => {
  const a = focus({}), b = focus({ start: `${TODAY} 12:00`, end: `${TODAY} 12:10`, minutes: 10 });
  const text = `# Focus Log\n\nMy text.\n\n${formatFocus(a)}\n${formatFocus(b)}\n`;
  const fixed = { ...b, end: `${TODAY} 12:30`, minutes: 30 };
  assert.equal(replaceFocus(text, b, fixed), text.replace(formatFocus(b), formatFocus(fixed)));
  assert.equal(replaceFocus(replaceFocus(text, b, fixed), fixed, b), text);
  assert.deepEqual(parseFocusLog(replaceFocus(text, a, null)), [b]);
  assert.throws(() => replaceFocus(text, fixed, null));
  assert.equal(applyPatch("- [ ] A [spent:: 50m]", { addSpent: -20 }, TODAY, "dataview"), "- [ ] A [spent:: 30m]");
  assert.equal(applyPatch("- [ ] A [spent:: 50m]", { addSpent: -50 }, TODAY, "dataview"), "- [ ] A");
});

test("past midnight, both dates show; steps count for their task", () => {
  const night = focus({ start: `${TODAY} 23:40`, end: "2026-12-26 00:20", minutes: 40 });
  assert.equal(diary(TODAY, [night], { practices: [], sessions: [] }, []).rows[0]?.when, "23:40 – 26 Dec 00:20");
  assert.equal(shortDate("2025-01-05 10:00", "2026"), "5 Jan 2025");
  const t = task({ title: "Solve paper", path: "Projects/Exam prep/Exam.md" });
  assert.deepEqual([focus({}), focus({ name: "Solve paper › Q1" }), focus({ name: "Solve paper 2" }), focus({ note: "Other" }), focus({ ritual: true })].map((s) => belongs(s, t)), [true, true, false, false, false]);
});

test("lines written when routines were called rituals still work", () => {
  const old = "## Log\n- 06:30 ✓ Exercise _10 min_ (ritual)\n";
  assert.equal(tickRitual(old, "## Log", "07:00", "Exercise", 45), "## Log\n- 06:30 · ✓ 45m · **Exercise**\n");
  assert.equal(tickRitual("## Log\n- 06:30 ✓ [[Exercise]] _10 min_ (routine) · [[E|note]]\n", "## Log", "07:00", "Exercise", 45, "[[Exercise]]"), "## Log\n- 06:30 · ✓ 45m · **[[Exercise]]** · [[E|note]]\n");
  const s = focus({ name: "Exercise", ritual: true, note: null });
  assert.deepEqual(parseFocusLog(formatFocus(s).replace(" · routine", " · ritual")), [s]);
  assert.equal(formatFocus(s).includes(" · routine"), true);
});

test("a routine's own note lists the days it was ticked, once each, and keeps your words", () => {
  const note = "# Walk\n\n## Notes\n\n### 2026-12-25\n\ncold\n";
  const one = tickInNote(note, "## Time log", "2026-12-25", "06:30", 15);
  assert.ok(one.endsWith("cold\n\n## Time log\n- 2026-12-25 06:30 ✓ 15m\n"));
  const two = tickInNote(one, "## Time log", "2026-12-26", "07:00", 60);
  assert.ok(two.includes("## Time log\n- 2026-12-26 07:00 ✓ 1h\n- 2026-12-25 06:30 ✓ 15m"));
  const said = two.replace("✓ 1h", "✓ 1h with a friend");
  assert.ok(tickInNote(said, "## Time log", "2026-12-26", "09:00", 80).includes("- 2026-12-26 07:00 ✓ 1h 20m with a friend\n"));
  assert.equal(tickInNote(two, "## Time log", "2026-12-26", "09:00", 0), one);
  assert.equal(tickInNote(note, "## Time log", "2026-12-26", "09:00", 0), note);
});

test("a routine's note sums up its days, consistency and time, and leaves your words alone", () => {
  const pr = (schedule: Schedule, from: string, to = "9999-12-31"): Practice => ({ name: "Walk", minutes: 5, from, to, goal: 1, schedule, why: "" });
  const did = (...dates: string[]) => dates.map((date) => ({ date, name: "Walk", minutes: 20 }));
  const book = { practices: [pr({ kind: "daily" }, "2026-11-29")], sessions: did("2026-11-29", "2026-12-01", "2026-12-24", "2026-12-25") };
  const got = routineSummary(book, "Walk", "2026-12-26");
  assert.deepEqual(got.slice(0, 4), [
    "- **Consistency:** 15% · 2 days in a row now · longest 2",
    "- **Days:** 28 in all since 2026-11-29 · 4 done · 23 missed · 1 can still be done",
    "- **Time spent:** 1h 20m in all · about 20m a day it was done",
    "- **Last done:** 2026-12-25",
  ]);
  assert.equal(got[4]?.startsWith("- **2026-12:** 3 done · 22 missed (2, 3, 4,"), true);
  assert.equal(got[5], "- **2026-11:** 1 done · 1 missed (30) · 20m");
  // Next year, last year is one line.
  assert.equal(routineSummary(book, "Walk", "2027-01-01").at(-1), "- **2026:** 4 done · 29 missed · 1h 20m");
  // Weekly: Monday 7 done on the 9th and again on the 10th, the 14th missed, the 21st open.
  const week = { practices: [pr({ kind: "week", days: [1] }, "2026-12-07")], sessions: did("2026-12-09", "2026-12-10") };
  assert.equal(routineSummary(week, "Walk", TODAY)[1], "- **Times due:** 3 in all since 2026-12-07 · 1 done · 1 missed · 1 can still be done · done on 2 days");
  assert.equal(routineSummary({ practices: [pr({ kind: "daily" }, "2026-12-20", "2026-12-21")], sessions: did("2026-12-20") }, "Walk", TODAY)[1], "- **Days:** 2 in all since 2026-12-20 · 1 done · 1 missed · ended 2026-12-21");
  assert.equal(routineSummary({ practices: [pr({ kind: "daily" }, TODAY)], sessions: [] }, "Walk", TODAY)[0], "- **Consistency:** counts from the first one done or missed");
  assert.deepEqual(routineSummary({ practices: [pr({ kind: "daily" }, "2027-01-01")], sessions: [] }, "Walk", TODAY), []);

  const note = "---\ntype: routine\n---\n\n# Walk\n\n**Why:** calm\n\n## Notes\n\n### 2026-12-25\n\ncold\n";
  const one = withRoutineSummary(note, ["- **Days:** 1", "- **2026-12:** 1 done"]);
  assert.equal(one, note.replace("## Notes", "## Summary\n- **Days:** 1\n- **2026-12:** 1 done\n\n## Notes"));
  assert.equal(withRoutineSummary(one, ["- **Days:** 1", "- **2026-12:** 1 done"]), one);
  const mine = one.replace("## Summary\n", "## Summary\nMy target is 80%.\n").replace("\n\n## Notes", "\n- **Shoes:** new\n\n## Notes");
  assert.equal(withRoutineSummary(mine, ["- **Days:** 2"]), mine.replace("- **Days:** 1\n- **2026-12:** 1 done", "- **Days:** 2"));
  assert.equal(withRoutineSummary(one.replaceAll("\n", "\r\n"), ["- **Days:** 2"]).includes("\r\n- **Days:** 2\r\n\r\n## Notes"), true);
});

test("a routine's name links to its note in the daily note, and lines from before are finished in the new form", () => {
  const e = (over: Partial<Entry> = {}): Entry => ({ start: "2026-12-26 16:11", end: null, minutes: 0, what: "Check balances", title: "Finance", link: "[[Finance]]", kind: "ritual", ...over });
  const done = { end: "2026-12-26 16:31", minutes: 20 };
  const head = "## Log\n";
  assert.equal(dailyLine(e(done)), "- 16:11-16:31 · 20m · **[[Finance]]**: Check balances");
  assert.equal(dailyLine(e({ ...done, what: "" })), "- 16:11-16:31 · 20m · **[[Finance]]**");
  for (const what of ["Check balances", ""]) {
    const [a, b] = [e({ what }), e({ what, ...done })];
    const want = { text: `${head}${dailyLine(b)} my words\n`, result: "changed" };
    assert.deepEqual(changeDaily(`${head}${dailyLine(a)} my words\n`, a, b), want);
    // Started before the update, stopped after it.
    assert.deepEqual(changeDaily(`${head}${dailyLine({ ...a, link: "" })} my words\n`, a, b), want);
    assert.deepEqual(changeDaily(`${head}${dailyLine(a)}\n`, a, null).text, head);
  }
  // Said only at the end what was done.
  assert.equal(changeDaily(head + dailyLine(e({ what: "" })), e({ what: "" }), e()).text, head + dailyLine(e()));
  const tick = tickRitual(head, "## Log", "06:30", "Walk", 10, "[[Walk]]");
  assert.equal(tick, "## Log\n- 06:30 · ✓ 10m · **[[Walk]]**\n");
  assert.equal(tickRitual(tick, "## Log", "07:00", "Walk", 0, "[[Walk]]"), head);
  assert.equal(tickRitual(tickRitual(head, "## Log", "06:30", "Walk", 10), "## Log", "07:00", "Walk", 20, "[[Walk]]"), tick.replace("10m", "20m"));
});

test("a routine's times are read back with their words, and one can be taken out", () => {
  const note = "# Walk\n\n**Why:** calm\n\n## Time log\n- 2026-12-26 07:00 → now · park\n- 2026-12-25 06:30 → 07:01 · 31m [mins:: 31] · Park, 2 rounds. Done: 3 km. Slow\n- 2026-12-24 23:50 → 2026-12-25 00:20 · 30m\n- 2026-12-23 ✓ 1h 5m · Done: far\n- 2026-12-22 06:30 ✓ 10m with a friend\n";
  const got = routineLines(note);
  assert.deepEqual(got.timed, [{ start: "2026-12-25 06:30", end: "2026-12-25 07:01", minutes: 31, words: "Park, 2 rounds. Done: 3 km. Slow" }, { start: "2026-12-24 23:50", end: "2026-12-25 00:20", minutes: 30, words: "" }]);
  assert.deepEqual([...got.ticks], [["2026-12-23", { clock: "", minutes: 65, words: "Done: far" }], ["2026-12-22", { clock: "06:30", minutes: 10, words: "with a friend" }]]);
  for (const [what, done] of [["Park, 2 rounds", "3 km. Slow"], ["", "far"], ["plan", ""], ["", ""]] as const) assert.deepEqual(splitSaid(joinSaid(what, done)), { what, got: done });
  assert.equal(dropTimed(note, "2026-12-24 23:50"), note.replace("- 2026-12-24 23:50 → 2026-12-25 00:20 · 30m\n", ""));
  assert.equal(dropTimed(note, "2026-12-26 07:00"), note);

  const f = read(`**Plan:** 5m · every day · 2026-12-01 → no end\n${note}- 2026-12-25 18:00 → 18:30 · 30m\n- 2026-12-25 ✓ 4m\n`, "Walk");
  // Midnight belongs to the day it began; a day done three times is three times and one total.
  assert.deepEqual(bookOf([f]).sessions.map((s) => [s.date, s.minutes]), [["2026-12-22", 10], ["2026-12-23", 65], ["2026-12-24", 30], ["2026-12-25", 65]]);
  assert.deepEqual(entriesOf(f).map((e) => [e.day, e.clock, e.minutes, e.what, e.got]), [["2026-12-25", "18:00", 30, "", ""], ["2026-12-25", "06:30", 31, "Park, 2 rounds", "3 km. Slow"], ["2026-12-25", "", 4, "", ""], ["2026-12-24", "23:50", 30, "", ""], ["2026-12-23", "", 65, "", "far"], ["2026-12-22", "06:30", 10, "with a friend", ""]]);
  assert.equal(timedOf(f).every((s) => s.ritual && s.name === "Walk"), true);
  // The running line is finished even when its words were changed: it's the only record.
  const run: Entry = { start: "2026-12-26 07:00", end: null, minutes: 0, what: "gym", title: "Walk", link: "", kind: "ritual" };
  const end = { ...run, end: "2026-12-26 07:40", minutes: 40 };
  assert.ok(changeTask(note, run, end, "4 km").text.includes("- 2026-12-26 07:00 → 07:40 · 40m · park. Done: 4 km\n"));
  assert.equal(changeTask(note, { ...run, kind: "note" }, { ...end, kind: "note" }).result, "edited");
});

test("a forgotten day is added without a time, in its place, and taken out again", () => {
  const note = "## Time log\n- 2026-12-26 07:00 ✓ 30m\n- 2026-12-24 07:00 ✓ 30m\n";
  const more = tickInNote(note, "## Time log", "2026-12-25", "", 20, "Done: far");
  assert.equal(more, note.replace("- 2026-12-24", "- 2026-12-25 ✓ 20m · Done: far\n- 2026-12-24"));
  assert.equal(tickInNote(more, "## Time log", "2026-12-25", "", 45, ""), more.replace("20m · Done: far", "45m"));
  assert.equal(tickInNote(more, "## Time log", "2026-12-25", "", 0), note);
  const mixed = "- 2026-12-18 ✓ 5m\n- 2026-12-24 18:00 → 18:20 · 20m\n- 2026-12-26 07:00 → now\nmine\n- 2026-12-24 ✓ 5m\n- 2026-12-25 06:00 ✓ 5m\n  - detail";
  assert.equal(sortTimes(mixed), "- 2026-12-26 07:00 → now\n- 2026-12-24 18:00 → 18:20 · 20m\n- 2026-12-18 ✓ 5m\nmine\n- 2026-12-25 06:00 ✓ 5m\n- 2026-12-24 ✓ 5m\n  - detail");
  const day = tickRitual("## Log\n- 09:00-09:10 **Tea** _10 min_\n", "## Log", "", "Walk", 20, "[[Walk]]");
  assert.ok(day.endsWith("_10 min_\n- ✓ 20m · **[[Walk]]**\n"));
  assert.equal(tickRitual(day, "## Log", "", "Walk", 0, "[[Walk]]"), "## Log\n- 09:00-09:10 **Tea** _10 min_\n");
});

test("a routine's days can change without losing or bending its history", () => {
  const p = (over: Partial<Practice> = {}): Practice => ({ name: "Walk", minutes: 30, from: "2026-12-01", to: "9999-12-31", goal: 24, schedule: { kind: "daily" }, why: "calm", ...over });
  const did = [{ date: "2026-12-02", name: "Walk", minutes: 30 }];
  // Same days: one plan, changed in place.
  assert.deepEqual(editPlans([p()], p(), p({ minutes: 45 }), TODAY, false), [p({ minutes: 45 })]);
  // New days count from today; the days before keep their rule.
  const week: Schedule = { kind: "week", days: [1] };
  const split = editPlans([p()], p(), p({ schedule: week }), TODAY, false);
  assert.deepEqual(split.map((x) => [x.from, x.to, x.schedule.kind]), [["2026-12-01", "2026-12-24", "daily"], [TODAY, "9999-12-31", "week"]]);
  assert.equal(missedDays({ practices: split, sessions: did }, "Walk", TODAY).length, 23);
  // It was a mistake from the start: only Mondays ever counted.
  assert.deepEqual(missedDays({ practices: editPlans([p()], p(), p({ schedule: week }), TODAY, true), sessions: did }, "Walk", TODAY), ["2026-12-14", "2026-12-07"]);
  // Ended, then taken up again: the rest between isn't missed.
  const over = p({ to: "2026-12-10" });
  assert.deepEqual(editPlans([over], over, p(), TODAY, false).map((x) => [x.from, x.to]), [["2026-12-01", "2026-12-10"], [TODAY, "9999-12-31"]]);
  assert.throws(() => editPlans([over], p(), p({ minutes: 5 }), TODAY, false));
  assert.equal(retitle("# Walk\n\n**Why:** calm\n\n# Walk", { name: "Walk", why: "calm" }, { name: "Stroll", why: "health" }), "# Stroll\n\n**Why:** health\n\n# Walk");
});

test("the old records move into each routine's note, all of them, and twice changes nothing", () => {
  const old = "# Practice\n\nMy rules.\n\n## Practising\n\n- Sit (calm) [kind:: Spirit] [mins:: 5] [from:: 2026-12-01] [to:: 2026-12-24] [goal:: 19] [why:: Calm]\n- Sit (calm) [mins:: 5] [from:: 2026-12-25] [to:: 9999-12-31] [goal:: 24] [on:: Mon] [why:: Calm]\n\n## Log\n\n- 2026-12-22 [did:: Sit (calm)] [mins:: 5] knees hurt\n- 2026-12-23 [did:: Sit (calm)] [mins:: 45]\n- 2026-12-24 [did:: Gone] [mins:: 7]\n";
  const s = (day: string, a: string, b: string, minutes: number, over: Partial<FocusSession> = {}): FocusSession => ({ start: `${day} ${a}`, end: `${day} ${b}`, minutes, name: "Sit calm", ritual: true, note: null, ...over });
  const log = [s("2026-12-23", "06:00", "06:30", 30), s("2026-12-23", "09:00", "09:30", 30, { name: "Paper", ritual: false }), s("2026-12-20", "23:50", "", 20, { end: "2026-12-21 00:10" })];
  const all = oldRecords(old, log, cleanName);
  assert.deepEqual([...all].map(([n, r]) => [n, r.practices.length, r.sessions.length, r.timed.length]), [["Sit (calm)", 2, 2, 2], ["Gone", 0, 1, 0]]);
  const sit = all.get("Sit (calm)");
  assert.ok(sit);
  // One of its times is in the note already, with your words.
  const note = "---\ntype: routine\n---\n\n# Sit (calm)\n\n**Why:** Calm\n**Record:** [[Practice]]\n\n## Notes\n\n## Time log\n- 2026-12-23 06:00 → 06:30 · 30m · slow\n";
  assert.equal(holdsOldRecords(note, "Sit (calm)", "Sit (calm)", sit), false);
  const one = withOldRecords(note, "Sit (calm)", sit, "## Time log");
  assert.equal(holdsOldRecords(one, "Sit (calm)", "Sit (calm)", sit), true);
  assert.equal(withOldRecords(one, "Sit (calm)", sit, "## Time log"), one);
  assert.deepEqual(bookOf([read(one, "Sit (calm)")]).sessions.map((x) => [x.date, x.minutes]), [["2026-12-20", 20], ["2026-12-22", 5], ["2026-12-23", 45]]);
  assert.ok(one.includes("06:30 · 30m · slow") && one.includes("### 2026-12-22\n\nknees hurt") && !one.includes("Record"));
  // Another routine's note under that name is refused.
  assert.equal(holdsOldRecords(one, "Sit (calm)", "Sit calm", sit), false);
  assert.equal(withoutOldRecords(old), "# Practice\n\nMy rules.\n");
  assert.ok(withoutOldRecords(old.replace("## Log\n", "## Log\n\nmy words\n")).endsWith("My rules.\n\n## Log\n\nmy words\n"));
  assert.equal(withoutOldRecords("## Log\n"), "## Log\n");
  const f = `# Focus Log\n\n${log.map(formatFocus).join("\n")}\n`;
  assert.deepEqual(parseFocusLog(withoutRoutines(f)).map((x) => x.name), ["Paper"]);
});

test("a weekly ritual is due from its day until done, and is one promise a week", () => {
  // 2026-12-20 and 27 are Sundays.
  const p: Practice = { name: "Finance check", minutes: 20, from: "2026-12-10", to: "9999-12-31", goal: 3, schedule: { kind: "week", days: [0] }, why: "Know where I stand" };
  const none = bookOf([read(noteOf(p, 20), p.name)]);
  assert.deepEqual(none.practices, [{ ...p, goal: none.practices[0]?.goal }]);
  assert.equal(lastDue(p, "2026-12-12"), null);
  assert.equal(lastDue(p, "2026-12-26"), "2026-12-20");
  assert.equal(isDue(none, p, "2026-12-12"), false);
  assert.equal(isDue(none, p, "2026-12-23"), true);
  const late = bookOf([read(noteOf(p, 20, "2026-12-22"), p.name)]);
  assert.equal(isDue(late, p, "2026-12-23"), false);
  assert.equal(isDue(late, p, "2026-12-27"), true);
  assert.equal(tally(none, p, "2026-12-23").missedYesterday, false);
  assert.deepEqual(discipline(late, [], "2026-12-27", 18), { kept: 1, promised: 2, percent: 50 });
  assert.deepEqual(discipline(none, [], "2026-12-25", 6), { kept: 0, promised: 0, percent: null });
});

test("schedules read back as written, and nonsense is refused", () => {
  const all: Schedule[] = [{ kind: "daily" }, { kind: "week", days: [1] }, { kind: "week", days: [1, 4] }, { kind: "week", days: [6, 0] }, { kind: "month", day: 5 }, { kind: "month", day: 31 }];
  for (const x of all) assert.deepEqual(parseSchedule(formatSchedule(x) ?? undefined), x);
  assert.deepEqual(all.map(formatSchedule), [null, "Mon", "Mon, Thu", "Sat, Sun", "day 5", "last day"]);
  assert.deepEqual(parseSchedule("thu,mon"), { kind: "week", days: [1, 4] });
  for (const bad of ["", "Xyz", "Mon, Xyz", "day 0", "day 32"]) assert.equal(parseSchedule(bad), null, bad);
  assert.equal(describeSchedule({ kind: "week", days: [4, 1] }), "every Monday and Thursday");
});

test("monthly turns land right in short months", () => {
  const last: Schedule = { kind: "month", day: 31 };
  assert.deepEqual(["2027-01-31", "2027-02-28", "2028-02-29", "2027-04-30", "2028-02-28", "2027-01-30"].map((d) => fallsOn(last, d)), [true, true, true, true, false, false]);
  assert.equal(fallsOn({ kind: "month", day: 30 }, "2027-02-28"), true);
  assert.equal(turns(last, "2027-01-01", "2027-12-31"), 12);
  assert.equal(turns({ kind: "week", days: [1, 4] }, "2026-12-28", "2027-01-10"), 4);
});

test("twice a week and monthly: each turn is its own promise, late still counts", () => {
  const base = { minutes: 20, from: "2026-12-01", to: "9999-12-31", goal: 3, why: "Strong" };
  const twice: Practice = { ...base, name: "Exercise", schedule: { kind: "week", days: [1, 4] } };
  // Mondays 21 and 28 Dec, Thursday 24 Dec 2026.
  const did = (p: Practice, ...dates: string[]) => bookOf([read(noteOf(p, 20, ...dates), p.name)]);
  const b = did(twice, "2026-12-22");
  assert.deepEqual(b.practices.map((x) => x.schedule), [twice.schedule]);
  assert.deepEqual(["2026-12-21", "2026-12-23", "2026-12-24", "2026-12-26"].map((d) => isDue(b, twice, d)), [false, false, true, true]);
  assert.deepEqual(discipline(b, [], "2026-12-27", 7), { kept: 1, promised: 2, percent: 50 });
  const monthly: Practice = { ...base, name: "Savings", from: "2026-12-26", schedule: { kind: "month", day: 1 } };
  assert.equal(lastDue(monthly, "2026-12-31"), null);
  assert.equal(isDue(did(monthly), monthly, "2027-01-20"), true);
  assert.equal(isDue(did(monthly, "2027-01-20"), monthly, "2027-01-31"), false);
  assert.equal(isDue(did(monthly, "2027-01-20"), monthly, "2027-02-01"), true);
  assert.deepEqual(discipline(did(monthly), [], "2027-01-31", 14), { kept: 0, promised: 1, percent: 0 });
});

const at = (s: string): number => stampMs(s);

test("times: loose typing, the last or next time the clock shows it, and midnight", () => {
  assert.deepEqual(["930", "9:30", "14 30", "9", "9pm", "25:00", "abc", ""].map(normalizeTime), ["09:30", "09:30", "14:30", "09:00", "21:00", "25:00", "abc", ""]);
  const now = at("2026-12-27 00:30");
  assert.equal(lastTime("23:50", now), at("2026-12-26 23:50"));
  assert.equal(lastTime("00:10", now), at("2026-12-27 00:10"));
  assert.equal(nextTime("00:20", at("2026-12-26 23:40")), at("2026-12-27 00:20"));
  assert.deepEqual(readSpan("2340", "0020", now), { ok: true, start: at("2026-12-26 23:40"), end: at("2026-12-27 00:20") });
  assert.deepEqual(readSpan("10:00", "", at("2026-12-26 10:30")), { ok: true, start: at("2026-12-26 10:00"), end: null });
  const wrong = readSpan("10:00", "09:00", at("2026-12-26 10:30"));
  assert.deepEqual([wrong.ok, wrong.ok ? "" : wrong.field], [false, "end"]);
  // An untouched start keeps its seconds.
  const exact = at("2026-12-26 10:00") + 42_000;
  assert.deepEqual(readSpan("10:00", "", at("2026-12-26 10:30"), { start: exact }), { ok: true, start: exact, end: null });
  assert.deepEqual([45, 60, 183].map(duration), ["45 min", "1h 00m", "3h 03m"]);
});

const entry = (over: Partial<Entry> = {}): Entry => ({ start: `${TODAY} 11:20`, end: `${TODAY} 12:05`, minutes: 45, what: "Step 1: free hours", title: "Goals", link: "[[Goals]]", kind: "note", ...over });

test("a daily line starts running and is completed in place, keeping what you added", () => {
  const live = entry({ end: null, minutes: 0 });
  assert.equal(dailyLine(live), "- 11:20 · ▶ running · **[[Goals]]**: Step 1: free hours");
  assert.equal(dailyLine(entry()), "- 11:20-12:05 · 45m · **[[Goals]]**: Step 1: free hours");
  assert.equal(dailyLine(entry({ what: "" })), "- 11:20-12:05 · 45m · **[[Goals]]**");
  assert.equal(dailyLine(entry({ kind: "inline", title: "Call bank", what: "", link: "[[Inbox]]" })), "- 11:20-12:05 · 45m · **Call bank** ([[Inbox]])");
  const note = `# Day\r\n\r\n## ☀️ Karma: Log\r\n${dailyLine(live)} phone rang\r\n\r\n## Next\r\n`;
  const done = changeDaily(note, live, entry());
  assert.equal(done.result, "changed");
  assert.equal(done.text, note.replace(`${dailyLine(live)}`, dailyLine(entry())));
  assert.equal(changeDaily(done.text, entry(), entry({ what: "Counted" })).text.includes("45m · **[[Goals]]**: Counted phone rang"), true);
  // Renamed note: Obsidian rewrote the link, the line is still ours.
  const renamed = done.text.replace("[[Goals]]", "[[Goals 2027]]");
  assert.match(changeDaily(renamed, entry(), entry({ end: `${TODAY} 12:15`, minutes: 55 })).text, /11:20-12:15 · 55m · \*\*\[\[Goals 2027\]\]\*\*: Step 1: free hours phone rang/);
  assert.equal(changeDaily(done.text, entry(), null).text, note.replace(`${dailyLine(live)} phone rang\r\n`, ""));
});

test("a line written before 2.4 is corrected into today's form, and keeps your words", () => {
  const to = (over: Partial<Entry> = {}): Entry => entry({ end: `${TODAY} 12:15`, minutes: 55, ...over });
  for (const [old, e, want] of [
    ["- 11:20-12:05 [[Goals]] › **Step 1: free hours** _45 min_ rang", {}, "- 11:20-12:15 · 55m · **[[Goals]]**: Step 1: free hours rang"],
    ["- 11:20-12:05 [mins:: 45] [[Goals]] › **Step 1: free hours** _45 min_", { mins: true }, "- 11:20-12:15 [mins:: 55] **[[Goals]]**: Step 1: free hours"],
    ["- 11:20-12:05 **Call bank › Ask** _45 min_ ([[Inbox]])", { kind: "inline", title: "Call bank", what: "Ask", link: "[[Inbox]]" }, "- 11:20-12:15 · 55m · **Call bank**: Ask ([[Inbox]])"],
    ["- 11:20-12:05 **[[Goals]]** _45 min_ (routine) · [[Goals#d|note]]", { kind: "ritual", what: "" }, "- 11:20-12:15 · 55m · **[[Goals]]** · [[Goals#d|note]]"],
  ] as [string, Partial<Entry>, string][]) {
    assert.deepEqual(changeDaily(old, entry(e), to(e)), { text: want, result: "changed" });
    assert.equal(changeDaily(old, entry(e), null).text, "");
    const again = changeDaily(want, to(e), entry(e));
    assert.equal(changeDaily(again.text, entry(e), to(e)).text, want);
  }
  const live = entry({ end: null, minutes: 0 });
  assert.equal(changeDaily("- 11:20 ▶ [[Goals]] › **Step 1: free hours** _running_", live, entry()).text, dailyLine(entry()));
  // A moment you logged at the same minute isn't the running line.
  assert.equal(changeDaily("- 11:20 · **Tea**", live, entry()).result, "missing");
});

test("a line you reworded is left alone; a deleted one is reported missing", () => {
  const mine = "## Log\n- 11:20-12:05 I sat and counted days\n";
  assert.deepEqual(changeDaily(mine, entry(), entry({ minutes: 50 })), { text: mine, result: "edited" });
  assert.equal(changeDaily("## Log\n", entry(), null).result, "missing");
  const task = `## Time log\n- ${TODAY} 11:20 → 12:05 · 45m · my own words\n`;
  assert.deepEqual(changeTask(task, entry(), entry({ minutes: 50 })), { text: task, result: "edited" });
});

test("a task line: running, finished with what got done, corrected, past midnight", () => {
  const live = entry({ end: null, minutes: 0 });
  assert.equal(taskLine(live), `- ${TODAY} 11:20 → now · Step 1: free hours`);
  const done = changeTask(taskLine(live), live, entry(), "counted 6 days").text;
  assert.equal(done, `- ${TODAY} 11:20 → 12:05 · 45m · Step 1: free hours. Done: counted 6 days`);
  assert.equal(done, taskLine(entry(), "counted 6 days"));
  assert.equal(changeTask(done, entry(), entry({ end: `${TODAY} 12:20`, minutes: 60, what: "Free hours" })).text, `- ${TODAY} 11:20 → 12:20 · 1h · Free hours. Done: counted 6 days`);
  assert.equal(taskLine(entry({ start: `${TODAY} 23:40`, end: "2026-12-26 00:20", minutes: 40, what: "" })), `- ${TODAY} 23:40 → 2026-12-26 00:20 · 40m`);
  // Nothing said at the start, said at the end.
  const blank = entry({ end: null, minutes: 0, what: "" });
  assert.equal(changeTask(taskLine(blank), blank, entry()).text, taskLine(entry()));
});

test("what's below a line goes along with it, and the next line comes after it", () => {
  const log = insertUnderHeading("## Log\r\n- 09:00 · **A**\r\n\t- Why: x\r\n- 12:00 · **C**\r\n", "## Log", "- 10:00 · **B**\n\t- Why: y\n\t- Result: z");
  assert.equal(log, "## Log\r\n- 09:00 · **A**\r\n\t- Why: x\r\n- 10:00 · **B**\r\n\t- Why: y\r\n\t- Result: z\r\n- 12:00 · **C**\r\n");
  assert.ok(insertUnderHeading(log, "## Log", "- 13:00 · **D**").endsWith("**C**\r\n- 13:00 · **D**\r\n"));
  assert.equal(strong("a".repeat(61)), "a".repeat(61));
});

test("lines go under the right heading in time order; a missing heading is added", () => {
  const day = "## ☀️ Karma: Log\n- 08:05-11:08 **A** _3h 03m_\n- 14:00 ▶ **C** _running_\n\n## Backlog\n- x\n";
  assert.equal(findHeading(day.split("\n"), "## Log"), 0);
  assert.equal(insertUnderHeading(day, "## Log", "- 11:10-11:20 **B** _10 min_").split("\n")[2], "- 11:10-11:20 **B** _10 min_");
  assert.equal(insertUnderHeading("# T\n", "## Time log", "- a"), "# T\n\n## Time log\n- a\n");
  const log = `## Time log\n- ${TODAY} 08:05 → 11:08 · 3h3m\n`;
  assert.equal(insertUnderHeading(log, "## Time log", taskLine(entry()), "newest").split("\n")[1], taskLine(entry()));
  const code = "```\n## Log\n```\n";
  assert.equal(findHeading(code.split("\n"), "## Log"), -1);
});

test("the summary is one pair of lines under the title, rewritten in place", () => {
  const note = "---\ntype: task\n---\n# Goals\n\nText.\n";
  const once = withSummary(note, "A year gets wasted", "45m · 1 session", "top", "## Time log");
  assert.equal(once, "---\ntype: task\n---\n# Goals\n\n**Purpose:** A year gets wasted\n**Time:** 45m · 1 session\n\nText.\n");
  assert.equal(withSummary(once, "Changed", "1h · 2 sessions", "top", "## Time log"), once.replace("A year gets wasted", "Changed").replace("45m · 1 session", "1h · 2 sessions"));
  assert.equal(withSummary(note, "x", "y", "off", "## Time log"), note);
  assert.equal(withSummary("---\na: 1\n---\nText\n", "", "5m · 1 session", "top", ""), "---\na: 1\n---\n\n**Time:** 5m · 1 session\n\nText\n");
});

test("the old time block turns into lines, newest first, and nothing else moves", () => {
  const note = "# A\n\n## Time log\n```yukti-time\n```\n- old\n";
  const a = entry(), b = entry({ start: `${TODAY} 14:00`, end: `${TODAY} 14:10`, minutes: 10, what: "" });
  assert.equal(withoutTimeBlock(note, [a, b]), `# A\n\n## Time log\n${taskLine(b)}\n${taskLine(a)}\n- old\n`);
  assert.equal(withoutTimeBlock("# A\n", [a]), "# A\n");
});

test("finished tasks and ticked rituals: one line, and it goes when undone", () => {
  const day = "## Log\n- 08:00-08:10 **A** _10 min_\n";
  const with1 = insertUnderHeading(day, "## Log", finishedLine("15:10", "[[Pay rent]]"));
  assert.equal(with1, `${day}- 15:10 · ✓ finished · **[[Pay rent]]**\n`);
  assert.equal(removeFinished(with1, "[[Pay rent]]"), day);
  assert.equal(removeFinished(`${day}- 15:10 ✓ [[Pay rent]] finished\n`, "[[Pay rent]]"), day);
  const r1 = tickRitual(day, "## Log", "06:30", "Exercise", 10);
  assert.equal(r1, "## Log\n- 06:30 · ✓ 10m · **Exercise**\n- 08:00-08:10 **A** _10 min_\n");
  assert.equal(tickRitual(r1, "## Log", "07:00", "Exercise", 45), r1.replace("✓ 10m", "✓ 45m"));
  assert.equal(tickRitual(r1, "## Log", "07:00", "Exercise", 0), day);
});

test("time on the smallest step adds up into everything above it", () => {
  const t = task({ title: "Release report", path: "n/R.md" });
  const s = (what: string, minutes: number): FocusSession => focus({ name: nameOf(t.title, what), note: "n/R", minutes });
  const all = [s("Draft intro › Find sources", 30), s("Draft intro", 20), s("Test links", 15)];
  assert.equal(all.every((x) => belongs(x, t)), true);
  const on = (step: string): number => all.filter((x) => { const w = whatOf(x.name, t.title); return w === step || w.startsWith(`${step} › `); }).reduce((n, x) => n + x.minutes, 0);
  assert.deepEqual([on("Draft intro › Find sources"), on("Draft intro"), on("Test links"), all.reduce((n, x) => n + x.minutes, 0)], [30, 50, 15, 65]);
});

test("steps inside steps: open ones only, the deepest one In progress is the one you're on", () => {
  const sub = (text: string, status: "open" | "doing" | "done", children: Task["subtasks"] = []): Task["subtasks"][number] => ({ text, status, children, line: 0, raw: "" });
  const tree = [sub("Draft", "doing", [sub("Find", "doing"), sub("Read", "done")]), sub("Test", "open")];
  assert.deepEqual(openSteps(tree).map((x) => x.name), ["Draft", "Draft › Find", "Test"]);
  assert.equal(activeStep(tree)?.name, "Draft › Find");
});

test("can it be done today: fits, part, no, over, no time set", () => {
  const p = { ratio: 1, samples: 5, measured: true };
  const day = [task({ estMinutes: 60 }), task(), task({ estMinutes: 120 }), task({ estMinutes: 30 }), task({ estMinutes: 30, spentMinutes: 45 })];
  assert.deepEqual(fits(day, p, 100, 240), [{ kind: "fits", need: 60, doneIn: 60 }, { kind: "unset" }, { kind: "part", need: 120, room: 40 }, { kind: "no", need: 30 }, { kind: "over", by: 15 }]);
  // Your real pace counts, and a task given in days takes at most one day of it.
  assert.deepEqual(fits([task({ estMinutes: 60 })], { ...p, ratio: 2 }, 100, 240), [{ kind: "part", need: 120, room: 100 }]);
  assert.deepEqual(fits([task({ estMinutes: 720, estDays: 3 })], p, 240, 240), [{ kind: "fits", need: 240, doneIn: 240 }]);
  assert.deepEqual([timeLeft(240, 75, 600), timeLeft(240, 75, 50), timeLeft(120, 183, 600), timeLeft(120, 0, -30)], [165, 50, 0, 0]);
});

test("the day block doesn't repeat what's written as text", () => {
  const row = { when: "11:20–12:05", minutes: 45, name: "Goals", ritual: false, done: false, note: "n/Goals" };
  assert.equal(isWritten(row, dailyLine(entry())), true);
  assert.equal(isWritten(row, "- 11:30-12:05 other"), false);
  assert.equal(isWritten({ ...row, when: null, minutes: null, done: true }, finishedLine("15:10", "[[Goals]]")), true);
});

test("a linked project leaves nothing in the title, and dates change without losing it", () => {
  const line = "- [ ] Buy watch [due:: 2026-12-28] [project:: [[Regular]]] [priority:: high]";
  assert.equal(cleanTitle(line), "Buy watch");
  assert.equal(cleanTitle("- [ ] Read [[Notes|my notes]] (project:: [[A (b)]]) now"), "Read my notes now");
  assert.equal(inlineField(line, "project"), "[[Regular]]");
  assert.equal(applyPatch(line, { due: "2027-01-02" }, TODAY, "dataview"), "- [ ] Buy watch [project:: [[Regular]]] [priority:: high] [due:: 2027-01-02]");
  assert.equal(applyPatch(line, { due: null }, TODAY, "dataview"), "- [ ] Buy watch [project:: [[Regular]]] [priority:: high]");
  assert.equal(applyPatch("- [ ] A 📅 2026-12-28 ^id", { due: "2027-01-02" }, TODAY, "emoji"), "- [ ] A 📅 2027-01-02 ^id");
  const t = { scheduled: null, due: "2026-12-28" };
  assert.deepEqual(datesPatch(t, null, "2026-12-28"), {});
  assert.deepEqual(datesPatch(t, null, null), { due: null });
  assert.deepEqual(datesPatch(t, "2026-12-27", "2026-12-28"), { status: "open", scheduled: "2026-12-27" });
});

test("ritual notes: a heading a day, newest first", () => {
  const n0 = "# Breathing\n\n**Why:** calm\n\n## Notes\n";
  const n1 = withDayNote(n0, "## Notes", "2026-12-26", "Counted to 20\nCold room");
  assert.equal(n1, "# Breathing\n\n**Why:** calm\n\n## Notes\n\n### 2026-12-26\n\nCounted to 20\nCold room\n");
  const n2 = withDayNote(n1, "## Notes", "2026-12-26", "Evening too");
  assert.equal(n2, `${n1}\nEvening too\n`);
  const n3 = withDayNote(n2, "## Notes", "2026-12-27", "Day two");
  assert.ok(n3.indexOf("### 2026-12-27") < n3.indexOf("### 2026-12-26") && n3.includes("Day two\n\n### 2026-12-26"));
  assert.ok(withDayNote(`${n1}\n## Links\n- a\n`, "## Notes", "2026-12-26", "x").endsWith("Cold room\n\nx\n\n## Links\n- a\n"));
  assert.ok(withDayNote("mine", "## Notes", "2026-12-26", "x").startsWith("mine\n\n## Notes\n\n### 2026-12-26"));
  assert.equal(withDayNote(n0.replace(/\n/g, "\r\n"), "## Notes", "2026-12-26", "a\nb").replace(/\r\n/g, "").includes("\n"), false);

});

test("a number of times on any days: only a week or month that ends short is missed", () => {
  const p: Practice = { name: "Volleyball", minutes: 45, from: "2026-12-07", to: "9999-12-31", goal: 7, schedule: { kind: "times", times: 2, per: "week" }, why: "fun" };
  const book = (x: Practice, ...days: string[]) => ({ practices: [x], sessions: days.map((date) => ({ date, name: x.name, minutes: 45 })) });
  for (const [text, want] of [["once a week", 1], ["twice a week", 2], ["3 times a month", 3]] as const) {
    const s = parseSchedule(text);
    assert.equal(s?.kind === "times" && s.times, want);
    assert.equal(formatSchedule(s as Schedule), text);
  }
  for (const bad of ["0 times a week", "8 times a week", "29 times a month", "2 times a year"]) assert.equal(parseSchedule(bad), null, bad);
  // Weeks of 7 Dec: both done. 14 Dec: one. 21 Dec: now, one done on Wednesday.
  const b = book(p, "2026-12-08", "2026-12-13", "2026-12-20", "2026-12-23");
  assert.deepEqual([quotaOf(b, p, "2026-12-26")?.days.length, quotaOf(b, p, "2026-12-26")?.target], [1, 2]);
  assert.equal(isDue(b, p, "2026-12-26"), false);
  assert.equal(isDue(b, p, "2026-12-27"), true);
  assert.equal(isDue(book(p, "2026-12-26"), p, "2026-12-26"), false);
  const y = yearLines(b, 2026, "2026-12-26")[0];
  assert.deepEqual([y?.done, y?.missed, y?.percent], [4, 1, 80]);
  assert.deepEqual(missedDays(b, p.name, "2026-12-26"), []);
  assert.deepEqual(discipline(b, [], "2026-12-20", 14), { kept: 3, promised: 4, percent: 75 });
  assert.equal(runNow(b, p, "2026-12-26"), 1);
  assert.equal(routineSummary(b, p.name, "2026-12-26").some((l) => l.includes("2026-12:** 4 done · 1 missed ·")), true);
  // A second session on one day isn't a second time, and more than asked is no harm.
  assert.equal(quotaOf(book(p, "2026-12-21", "2026-12-21"), p, "2026-12-26")?.days.length, 1);
  assert.equal(yearLines(book(p, "2026-12-07", "2026-12-08", "2026-12-09"), 2026, "2026-12-13")[0]?.done, 2);
});

test("the part-month it starts in is never missed, and any months and years join up", () => {
  const p: Practice = { name: "Volleyball", minutes: 45, from: "2026-12-27", to: "9999-12-31", goal: 2, schedule: { kind: "times", times: 3, per: "month" }, why: "fun" };
  const b = { practices: [p], sessions: [{ date: "2027-01-31", name: p.name, minutes: 45 }] };
  assert.equal(yearLines(b, 2026, "2027-03-01")[0]?.missed, 0);
  const y = yearLines(b, 2027, "2027-03-01")[0];
  assert.deepEqual([y?.done, y?.missed], [1, 5]);
  assert.equal([...(y?.marks ?? [])].every(([d]) => d >= "2027-01-01" && d <= "2027-02-28"), true);
  assert.deepEqual(ritualsOn(b, "2027-03-05", "2027-03-01"), []);
  assert.equal(quotaOf(b, p, "2026-12-30")?.target, 3);
  assert.equal(quotaOf(b, { ...p, from: "2026-12-30" }, "2026-12-30")?.target, 2);
});

test("a part-week never asks for today", () => {
  const p: Practice = { name: "Swim", minutes: 15, from: "2026-12-27", to: "9999-12-31", goal: 7, schedule: { kind: "times", times: 2, per: "week" }, why: "fun" };
  assert.equal(isDue({ practices: [p], sessions: [] }, p, "2026-12-27"), false);
  assert.equal(isDue({ practices: [p], sessions: [] }, p, "2027-01-02"), true);
  assert.equal(isDue({ practices: [p], sessions: [] }, p, "2027-01-01"), false);
});

test("no particular day: counted, never due, never missed", () => {
  const p: Practice = { name: "Volleyball", minutes: 45, from: "2026-12-01", to: "9999-12-31", goal: 1, schedule: { kind: "any" }, why: "fun" };
  const none = { practices: [p], sessions: [] };
  const b = { practices: [p], sessions: [{ date: "2026-12-20", name: p.name, minutes: 45 }] };
  assert.deepEqual(parseSchedule("any day"), { kind: "any" });
  assert.equal(formatSchedule(p.schedule), "any day");
  assert.equal(isDue(none, p, "2026-12-26"), false);
  assert.equal(discipline(b, [], "2026-12-25", 14).percent, null);
  assert.equal(yearLines(none, 2026, "2026-12-26").length, 1);
  assert.deepEqual([yearLines(b, 2026, "2026-12-26")[0]?.days, yearLines(b, 2026, "2026-12-26")[0]?.missed], [1, 0]);
  assert.equal(runNow(b, p, "2026-12-26"), 0);
  assert.equal(routineSummary(b, p.name, "2026-12-26")[0], "- **Days:** 1 done since 2026-12-01");
  for (const schedule of [p.schedule, { kind: "times", times: 3, per: "month" } as const]) {
    const text = `---\ntype: routine\n---\n# Volleyball\n${formatPlan({ ...p, schedule })}\n`;
    assert.deepEqual(parseRoutine(text, "Volleyball")?.plans[0]?.schedule, schedule);
  }
});

test("the template goes into a new routine's note once, and nothing it's counted from changes", () => {
  const own = ["## Summary", "## Notes", "## Time log"];
  const note = "# X\n\n**Why:** y\n**Plan:** 5m · every day · 2026-12-27 → no end\n\n## Summary\n- mine\n\n## Notes\n\n## Time log\n- 2026-12-27 07:00 ✓ 5m\n";
  const done = withTemplate(note, ROUTINE_TEMPLATE, {}, own);
  assert.deepEqual(done.match(/^## .+$/gm), ["## Summary", "## Try next", "## How to do it", "## What works", "## What doesn't work", "## Notes", "## Time log"]);
  assert.equal(withTemplate(done, ROUTINE_TEMPLATE, {}, own), done);
  const [a, b] = [parseRoutine(done, "X"), parseRoutine(note, "X")];
  assert.deepEqual([a?.plans, a?.lines, a?.next], [b?.plans, b?.lines, null]);
  // Your own, in any language. Words above its first part, and headings the note uses itself, are left out.
  const mine = withTemplate(note, "---\ntype: x\n---\nHow to use this.\n\n## Mejorar {{title}}\n**Qué ayuda:** \n\n## Notes\nno\n", { title: "X" }, own);
  assert.equal(mine, note.replace("## Notes", "## Mejorar X\n**Qué ayuda:**\n\n## Notes"));
  assert.equal(withTemplate(note, "nothing here", {}, own), note);
});

test("the last answer is read back for the next start", () => {
  // As 2.3 and 2.4 wrote it, under its day.
  let t = withDayNote("# V\n\n## Notes\n", "## Notes", "2026-12-27", "Windy\n- **Next time:** Toss higher");
  t = withDayNote(t, "## Notes", "2026-12-29", "Good day");
  assert.equal(lastAnswer(t), "Toss higher");
  const own = ["## Summary", "## Notes", "## Time log"];
  // Answered once, it isn't asked again, and the day's words stay.
  const done = withLesson(t, { tried: "Toss higher", helped: true, next: "" }, own);
  assert.equal(lastAnswer(done), null);
  assert.ok(done.includes("## What works\n- Toss higher\n") && done.includes("- **Next time:** Toss higher"));
});

test("what you tried moves to the list it belongs in, and nothing else in the note changes", () => {
  const own = ["## Summary", "## Notes", "## Time log"];
  const say = (t: string, tried: string | null, helped: boolean | null, next: string): string => withLesson(t, { tried, helped, next }, own);
  const plain = "# V\n\n## Summary\n- x\n\n## Notes\n\n### 2026-12-27\nmine\n\n## Time log\n- 2026-12-27 07:00 ✓ 5m\n";
  assert.equal(say(plain, null, null, ""), plain);
  assert.equal(say(plain, "a", null, ""), plain);
  const one = say(plain, null, null, "Move my feet first");
  const lists = (a: string, b: string, c: string): string => plain.replace("## Notes", `## Try next\n${a}\n\n## What works\n${b}\n\n## What doesn't work\n${c}\n\n## Notes`);
  assert.equal(one, lists("- Move my feet first", "- ", "- "));
  assert.equal(lastAnswer(one), "Move my feet first");
  const two = say(one, "Move my feet first", true, "Call early");
  assert.equal(two, lists("- Call early", "- Move my feet first", "- "));
  // Not answered: it stays, below the newer one.
  assert.equal(say(two, "Call early", null, "Bend"), lists("- Bend\n- Call early", "- Move my feet first", "- "));
  assert.equal(say(two, "Call early", false, ""), lists("- ", "- Move my feet first", "- Call early"));
  assert.equal(say(say(two, "Call early", true, ""), "Call early", true, ""), lists("- ", "- Move my feet first\n- Call early", "- "));
  // Written by hand: a tick box with a line below it, headings with a mark, Windows line ends.
  const hand = "## 🎯 Try next\r\n- [ ] Toss low\r\n\t- like Ravi\r\n- Later\r\n\r\n## What works\r\nThese do:\r\n\r\n- Old\r\n\r\n## What doesn’t work\r\n\r\n## Notes\r\n";
  assert.equal(lastAnswer(hand), "Toss low");
  assert.equal(say(hand, "Toss low", true, ""), "## 🎯 Try next\r\n- Later\r\n\r\n## What works\r\nThese do:\r\n\r\n- Old\r\n- Toss low\r\n\t- like Ravi\r\n\r\n## What doesn’t work\r\n\r\n## Notes\r\n");
  assert.equal(lastAnswer("## Try next\n- \n"), null);
});
