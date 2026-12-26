// Plain-DOM rendering for the scoreboard and the menu. No Obsidian imports, so it can be previewed in any browser.
import { DateFilter, PRIORITIES, PriorityId, Score, fmtDur } from "./core";

function h<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const el = parent.ownerDocument.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  parent.appendChild(el);
  return el;
}

function meter(parent: HTMLElement, value: number, max: number, label: string): void {
  const track = h(parent, "div", "wos-meter");
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-label", label);
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", String(max));
  track.setAttribute("aria-valuenow", String(Math.min(value, max)));
  const fillEl = h(track, "div", "wos-meter-fill");
  fillEl.style.width = `${max <= 0 ? 0 : Math.min(100, Math.round((value / max) * 100))}%`;
}

function trend(now: number, before: number): string {
  return now > before ? "▲" : now < before ? "▼" : "=";
}

export function renderScore(root: HTMLElement, s: Score): void {
  root.textContent = "";
  root.classList.add("wos-board");

  const tiles = h(root, "div", "wos-tiles");
  const tile = (label: string, value: string, sub: string): HTMLElement => {
    const t = h(tiles, "div", "wos-tile");
    h(t, "div", "wos-tile-label", label);
    h(t, "div", "wos-tile-value", value);
    h(t, "div", "wos-tile-sub", sub);
    return t;
  };

  const today = tile("Today", fmtDur(s.today), `${s.sessions} session${s.sessions === 1 ? "" : "s"} · yesterday ${fmtDur(s.yesterday)} ${trend(s.today, s.yesterday)}`);
  meter(today, s.today, s.goal, "Daily goal");
  h(today, "div", "wos-tile-sub", s.today >= s.goal ? `Goal of ${fmtDur(s.goal)} reached 🎯` : `${fmtDur(s.goal - s.today)} to the ${fmtDur(s.goal)} goal`);

  tile("Streak", `🔥 ${s.streak}`, `day${s.streak === 1 ? "" : "s"} in a row · best ${s.best}`);
  tile("This week", fmtDur(s.week), `last week ${fmtDur(s.lastWeek)} ${trend(s.week, s.lastWeek)} · ${s.weekDone} task${s.weekDone === 1 ? "" : "s"} finished`);

  const lv = tile(`Level ${s.level}`, fmtDur(s.levelInto), `${fmtDur(s.levelNeed - s.levelInto)} to Level ${s.level + 1}`);
  meter(lv, s.levelInto, s.levelNeed, "Level progress");

  const inbox = tile("Inbox", s.inbox > 0 ? `📥 ${s.inbox}` : "📭 0", s.inbox > 0 ? "waiting · Menu → P to clear" : "empty");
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
    b.style.height = `${max <= 0 ? 0 : Math.round((d.mins / max) * 100)}%`;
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
      h(track, "div", "wos-row-bar").style.width = `${Math.round((mins / top) * 100)}%`;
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
      h(track, "div", "wos-row-bar").style.width = `${Math.round((mins / topK) * 100)}%`;
      h(row, "div", "wos-row-value", fmtDur(mins));
    }
  }
  if (s.doneToday.length) {
    h(proj, "div", "wos-panel-title wos-gap", "Finished today");
    for (const d of s.doneToday) h(proj, "div", "wos-done", `✅ ${d}`);
  }
}

export interface MenuItem {
  key: string;
  label: string;
  hint?: string;
  group: string;
  run: () => void;
}

export function renderMenu(root: HTMLElement, status: string, items: MenuItem[], onPick: (item: MenuItem) => void, version = ""): void {
  root.textContent = "";
  root.classList.add("wos-menu");
  h(root, "div", "wos-menu-status", status);
  const groups: string[] = [];
  for (const it of items) if (!groups.includes(it.group)) groups.push(it.group);
  groups.forEach((g, gi) => {
    h(root, "div", "wos-menu-group", g);
    // the first group holds the everyday buttons; later groups are drawn smaller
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
  h(root, "div", "wos-menu-foot", `Press the letter, or tap. Esc closes.${version ? ` · add-on version ${version}` : ""}`);
}

export interface TaskRow {
  key: string;
  title: string;
  sub: string;
  due: string | null;
  priority: PriorityId | null;
  done: boolean;
  /** `at` is where the tick is on the screen. */
  onToggle: (at: DOMRect) => void;
  onOpen: () => void;
}

export interface TaskGroup {
  name: string;
  rows: TaskRow[];
}

export interface FilterBar {
  current: DateFilter;
  onChange: (f: DateFilter) => void;
}

/** All · Due today or late · This week · On a date — picks which dated tasks the list shows. */
function renderFilterBar(root: HTMLElement, today: string, bar: FilterBar): void {
  const wrap = h(root, "div", "wos-task-filter");
  wrap.setAttribute("role", "group");
  wrap.setAttribute("aria-label", "Show tasks by date");
  const options: [string, DateFilter][] = [
    ["All", { mode: "all" }],
    ["Today + late", { mode: "soon" }],
    ["This week", { mode: "week" }],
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
  h(lab, "span", undefined, "On date");
  const input = h(lab, "input");
  input.type = "date";
  input.value = bar.current.mode === "on" ? bar.current.date : today;
  if (bar.current.mode === "on") lab.classList.add("is-active");
  input.addEventListener("change", () => {
    if (/^\d{4}-\d\d-\d\d$/.test(input.value)) bar.onChange({ mode: "on", date: input.value });
  });
}

export function renderTaskList(root: HTMLElement, today: string, sections: { title: string; empty: string; groups: TaskGroup[] }[], footer: HTMLElement | null, filter?: FilterBar): void {
  root.textContent = "";
  root.classList.add("wos-tasks");
  if (filter) renderFilterBar(root, today, filter);
  for (const sec of sections) {
    const count = sec.groups.reduce((n, g) => n + g.rows.length, 0);
    h(root, "div", "wos-tasks-title", `${sec.title} · ${count}`);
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

// ---------- the Session screen: one screen to start, log and stop ----------
//
// Not timing:  Task · What · Start [now] · End [empty] · Focus · Write to → ▶ Start   (the day is always today)
//              fill End and the button becomes ✔ Save (a finished piece of work; Focus is hidden)
// Timing:      the running task at the top · What · Start · End · Write to → ⏹ Stop  (or Save, keep going)

export type WriteTo = "both" | "task" | "daily";

export interface QuickOption {
  value: string;
  label: string;
}

export interface SessionState {
  /** Set while a timer runs: the screen then edits and stops it. */
  running: { title: string; isTask: boolean } | null;
  /** The picked note (any note in the vault), or "" for no task. */
  task: string;
  taskLabel: string;
  writeTo: WriteTo;
  focus: number;
  day: string;
  start: string;
  text: string;
}

export interface SessionValues {
  task: string;
  writeTo: WriteTo;
  focus: number;
  day: string;
  start: string;
  end: string;
  text: string;
  keepRunning: boolean;
}

/** Turns the Task box into a type-to-search box over every note; calls onPick(path, name) when one is chosen. */
export type TaskPicker = (input: HTMLInputElement, onPick: (path: string, label: string) => void) => void;

const WRITE_TO: { id: WriteTo; label: string }[] = [
  { id: "both", label: "Both" },
  { id: "task", label: "Task note" },
  { id: "daily", label: "Today's note" },
];

const FOCUS: { id: number; label: string }[] = [
  { id: 15, label: "15m" },
  { id: 25, label: "25m" },
  { id: 45, label: "45m" },
  { id: 60, label: "1h" },
  { id: 0, label: "No limit" },
];

function field(parent: HTMLElement, label: string, cls = ""): HTMLLabelElement {
  const l = h(parent, "label", `wos-q-field ${cls}`.trim());
  h(l, "span", "wos-q-label", label);
  return l;
}

/** A row of buttons where exactly one is picked (a radio group). */
function choiceRow<T>(parent: HTMLElement, label: string, items: { id: T; label: string }[], value: T, onPick: (v: T) => void): HTMLElement {
  const wrap = h(parent, "div", "wos-q-field");
  h(wrap, "span", "wos-q-label", label);
  const seg = h(wrap, "div", "wos-q-seg");
  seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-label", label);
  let cur = value;
  const btns: HTMLButtonElement[] = [];
  const paint = () =>
    btns.forEach((b, i) => {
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

/** Draws the Session screen and returns the "What" box, which gets the focus. Enter anywhere = the main button. */
export function renderSession(
  root: HTMLElement,
  s: SessionState,
  onSubmit: (v: SessionValues) => void,
  onMore?: () => void,
  attachTaskPicker?: TaskPicker,
): HTMLInputElement {
  root.textContent = "";
  root.classList.add("wos-quick");

  // 1. which note to log to: any note in the vault, or none (fixed while timing)
  let task = s.task;
  let taskLabel = s.taskLabel;
  let taskIn: HTMLInputElement | null = null;
  if (s.running) {
    h(root, "div", "wos-q-running", `▶ Now: ${s.running.title}`);
  } else {
    const tf = field(root, "Task (any note)");
    const row = h(tf, "div", "wos-q-taskrow");
    const input = h(row, "input", "wos-q-task");
    taskIn = input;
    input.type = "text";
    input.value = taskLabel;
    input.placeholder = "No task: today’s note only. Type to pick any note";
    input.autocomplete = "off";
    const clear = h(row, "button", "wos-q-clear", "✕");
    clear.type = "button";
    clear.setAttribute("aria-label", "No task");
    const set = (path: string, label: string) => {
      task = path;
      taskLabel = label;
      input.value = label;
      clear.hidden = !path;
      sync();
    };
    clear.hidden = !task;
    clear.addEventListener("click", () => set("", ""));
    attachTaskPicker?.(input, set);
    // only a picked note counts: typing without picking goes back to the last pick, an empty box means no task
    input.addEventListener("blur", () => {
      window.setTimeout(() => {
        if (input.value.trim() === "") set("", "");
        else if (input.value !== taskLabel) input.value = taskLabel;
      }, 150);
    });
  }

  // 2. what (always asked: saying it is what keeps you on it)
  const whatField = field(root, s.running ? "What are you doing?" : "What will you do?");
  const whatLabel = whatField.querySelector<HTMLSpanElement>(".wos-q-label");
  const text = h(whatField, "input", "wos-q-text");
  text.type = "text";
  text.value = s.text;
  text.placeholder = "One short line, e.g. write the first 3 lines";
  text.setAttribute("enterkeyhint", "go");
  text.autocomplete = "off";

  // 3. times: start is now unless changed; end is empty unless this already happened
  const times = h(root, "div", "wos-q-times");
  const startIn = h(field(times, s.running ? "Started" : "Start"), "input");
  startIn.type = "time";
  startIn.value = s.start;
  const endIn = h(field(times, "End (optional)"), "input");
  endIn.type = "time";

  // 4. how long to focus (only when starting)
  let focus = FOCUS.some((f) => f.id === s.focus) ? s.focus : 25;
  const focusRow = s.running ? null : choiceRow(root, "Focus for", FOCUS, focus, (v) => (focus = v));

  // 5. where to write (only when there is a task note; otherwise it is always today's note)
  let writeTo = s.writeTo;
  const writeRow = choiceRow(root, "Write to", WRITE_TO, writeTo, (w) => (writeTo = w));

  const err = h(root, "div", "wos-q-error");
  err.setAttribute("aria-live", "polite");

  const btns = h(root, "div", "wos-q-buttons");
  if (onMore) {
    const more = h(btns, "button", "wos-q-more", "☰ More");
    more.type = "button";
    more.setAttribute("aria-label", "More actions (the full menu)");
    more.addEventListener("click", onMore);
  }
  let keep: HTMLButtonElement | null = null;
  if (s.running) {
    keep = h(btns, "button", "wos-q-keep", "Save, keep going");
    keep.type = "button";
  }
  const main = h(btns, "button", "mod-cta wos-q-main");
  main.type = "button";

  const sync = () => {
    const ended = endIn.value !== "";
    main.textContent = s.running ? "⏹ Stop" : ended ? "✔ Save" : "▶ Start";
    if (whatLabel && !s.running) whatLabel.textContent = ended ? "What did you do?" : "What will you do?";
    if (focusRow) focusRow.hidden = ended;
    writeRow.hidden = s.running ? !s.running.isTask : task === "";
  };
  endIn.addEventListener("input", sync);
  sync();

  const submit = (keepRunning: boolean) => {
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
  root.addEventListener("keydown", (e: KeyboardEvent) => {
    // Enter in the Task box picks a suggestion, so it does not start the clock
    if (e.key === "Enter" && e.target !== taskIn && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLSelectElement)) {
      e.preventDefault();
      submit(false);
    }
  });
  return text;
}

export interface KindChoice {
  emoji: string;
  label: string;
}

/** "What are you doing?" — one tap on a kind; a description is optional. */
export function renderActivity(root: HTMLElement, kinds: KindChoice[], placeholder: string, onPick: (index: number, text: string) => void): HTMLInputElement {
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
  input.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onPick(0, input.value.trim());
    }
  });
  return input;
}

// ---------- the New task screen: name, where to add it (any note, remembered), task note or not ----------

export interface AddTaskState {
  /** The note the task is added to ("" = the default Tasks list). Remembered until changed. */
  addTo: string;
  addToLabel: string;
  /** Also make a task note with the 7 steps (remembered). */
  makeNote: boolean;
  /** A timer is running: "Add and start" then offers to come back to it. */
  running: boolean;
}

export interface AddTaskValues {
  name: string;
  addTo: string;
  makeNote: boolean;
  start: boolean;
}

/** Task name, "Add to" (type to pick any note), task-note box. Enter = Add (the clock is not touched). */
export function renderAddTask(root: HTMLElement, s: AddTaskState, onSubmit: (v: AddTaskValues) => void, attachPicker?: TaskPicker): HTMLInputElement {
  root.textContent = "";
  root.classList.add("wos-quick");

  const name = h(field(root, "New task (start with a verb)"), "input", "wos-q-text");
  name.type = "text";
  name.placeholder = "e.g. Call the supplier about prices";
  name.autocomplete = "off";
  name.setAttribute("enterkeyhint", "done");

  // where it goes: any note in any folder; empty = the Tasks list
  let addTo = s.addTo;
  let addToLabel = s.addToLabel;
  const tf = field(root, "Add to (any note, remembered)");
  const row = h(tf, "div", "wos-q-taskrow");
  const where = h(row, "input", "wos-q-task");
  where.type = "text";
  where.value = addToLabel;
  where.placeholder = "Tasks list (default). Type to pick any note";
  where.autocomplete = "off";
  const clear = h(row, "button", "wos-q-clear", "✕");
  clear.type = "button";
  clear.setAttribute("aria-label", "Use the default Tasks list");
  const set = (path: string, label: string) => {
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
  h(box, "span", undefined, "Make a task note (with the 7 steps)");

  const err = h(root, "div", "wos-q-error");
  err.setAttribute("aria-live", "polite");
  const btns = h(root, "div", "wos-q-buttons");
  const startBtn = h(btns, "button", "wos-q-keep", s.running ? "▶ Add and switch (come back after)" : "▶ Add and start");
  startBtn.type = "button";
  const addBtn = h(btns, "button", "mod-cta wos-q-main", "📝 Add");
  addBtn.type = "button";

  const submit = (start: boolean) => {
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
  root.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter" && e.target !== where && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      submit(false);
    }
  });
  return name;
}

// ---------- the Note-the-time screen (Ctrl+Shift+J): what happened, which note, where to write ----------

export interface JotState {
  /** The note picked last time ("" = none: today's note only). Remembered until changed. */
  task: string;
  taskLabel: string;
  writeTo: WriteTo;
}

export interface JotValues {
  text: string;
  /** "HH:MM" from the time picker, or "" (then a time typed at the start of the text, else now). */
  time: string;
  /** Free text such as "call idea" or "#call, #idea"; turned into #tags. "" = none. */
  tags: string;
  task: string;
  writeTo: WriteTo;
}

/** "3:00 ate lunch" + optional time + optional tags + Task (any note) + Write to. Enter = save. Returns the text box. */
export function renderJot(root: HTMLElement, s: JotState, onSubmit: (v: JotValues) => void, attachPicker?: TaskPicker): HTMLInputElement {
  root.textContent = "";
  root.classList.add("wos-quick");

  const text = h(field(root, "What did you do?"), "input", "wos-q-text");
  text.type = "text";
  text.placeholder = "e.g. called the supplier, or 3:00 ate lunch";
  text.autocomplete = "off";
  text.setAttribute("enterkeyhint", "done");

  // optional: a time (empty = typed time or now) and tags
  const extras = h(root, "div", "wos-q-times");
  const timeField = field(extras, "At (optional, empty = now)");
  const timeRow = h(timeField, "div", "wos-q-taskrow");
  const timeIn = h(timeRow, "input");
  timeIn.type = "time";
  const nowBtn = h(timeRow, "button", "wos-q-clear", "✕");
  nowBtn.type = "button";
  nowBtn.setAttribute("aria-label", "Clear the time (use now)");
  const syncNow = () => (nowBtn.hidden = timeIn.value === "");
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
  const clear = h(row, "button", "wos-q-clear", "✕");
  clear.type = "button";
  clear.setAttribute("aria-label", "No task");
  const writeRow = choiceRow(root, "Write to", WRITE_TO, writeTo, (w) => (writeTo = w));
  const set = (path: string, label: string) => {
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
  const save = h(btns, "button", "mod-cta wos-q-main", "✔ Save");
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
  root.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter" && e.target !== where && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      submit();
    }
  });
  return text;
}
