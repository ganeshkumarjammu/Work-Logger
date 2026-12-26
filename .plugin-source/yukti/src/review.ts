import { addDays, daysBetween, reviewQueue, similarKey } from "./insight";
import { IGNORED, SOMEDAY, type Task, type TaskPatch } from "./model";
import { openMoveMenu } from "./move-menu";
import { applyAll, moreAction } from "./today";
import { button, formatDate, kindMark, renderRow, setStatus, todayIso, type PaneHost } from "./ui";

interface Verdict {
  key: string;
  label: string;
  done: string;
  hint: string;
  patch: (today: string) => TaskPatch;
}

/** No "keep" on purpose: keeping without deciding is how the pile grew. */
const VERDICTS: readonly Verdict[] = [
  { key: "today", label: "Today", done: "Added to today", hint: "It matters and I'll do it now", patch: () => ({ status: "now" }) },
  { key: "week", label: "Next week", done: "Set for next week", hint: "Planned for 7 days from now", patch: (today) => ({ status: "open", scheduled: addDays(today, 7) }) },
  { key: "someday", label: "Someday", done: "Moved to Someday", hint: "A good idea, not now", patch: () => ({ status: "someday" }) },
  { key: "done", label: "Already done", done: "Marked done", hint: "I did this", patch: () => ({ status: "done" }) },
  { key: "drop", label: "Drop", done: "Dropped", hint: "Stays in the note, marked [-]", patch: () => ({ status: "cancelled" }) },
];

/** Kept with the closed sections: here it means "one at a time" instead of the whole list. */
const ONE = "review-one";

/** Every old task in one list, by the note it sits in, or one at a time. One verdict each, or one for all you ticked. */
export class ReviewPane {
  /** Handled or skipped in this sitting, so the next task appears at once instead of after the rescan. */
  private readonly passed = new Set<string>();
  private readonly openLists = new Set<string>();
  private current: Task | null = null;
  private readonly chosen = new Set<string>();

  constructor(private readonly host: PaneHost) {}

  /** Keys 1 to 5 give a verdict; S skips. */
  onKey(key: string): boolean {
    const t = this.current;
    if (!t) return false;
    if (key === "s" || key === "S") {
      this.skip(t);
      return true;
    }
    const v = /^[1-5]$/.test(key) ? VERDICTS[Number(key) - 1] : undefined;
    if (!v) return false;
    this.decide([t], v);
    return true;
  }

  private skip(t: Task): void {
    this.passed.add(t.id);
    this.host.refresh();
  }

  private decide(tasks: readonly Task[], v: Verdict): void {
    const today = todayIso();
    for (const t of tasks) {
      this.passed.add(t.id);
      this.chosen.delete(t.id);
    }
    const first = tasks[0];
    const label = tasks.length === 1 && first ? `${v.done}: ${first.title}` : `${v.done}: ${tasks.length} tasks`;
    const release = (): void => {
      for (const t of tasks) this.passed.delete(t.id);
    };
    void this.host
      .act(label, async () => {
        const undo = await applyAll(this.host, tasks, () => v.patch(today));
        return undo && (async () => {
          release();
          await undo();
        });
      })
      .then((ok) => {
        if (ok) return;
        release();
        this.host.refresh();
      });
  }

  render(root: HTMLElement, all: readonly Task[]): void {
    const { host } = this;
    const today = todayIso();
    const queue = reviewQueue(all, today, host.plugin.settings.staleDays);
    const waiting = queue.filter((t) => !this.passed.has(t.id));
    const t = waiting[0] ?? null;
    const one = host.plugin.settings.folded.includes(ONE);
    this.current = one ? t : null;

    const page = root.createDiv({ cls: "th-page" });
    if (t) {
      this.renderHead(page, waiting.length, one);
      if (one) this.renderOne(page, t, waiting, today);
      else this.renderAll(page, waiting, today);
    } else this.renderEmpty(page, queue);
    this.renderLists(page, all.filter((x) => x.status === "someday"), today);
  }

  private renderEmpty(page: HTMLElement, queue: readonly Task[]): void {
    const { host } = this;
    const skipped = queue.filter((t) => this.passed.has(t.id)).length;
    page.createEl("h3", { text: "Nothing old is waiting" });
    page.createEl("p", { cls: "th-empty", text: `Open tasks come here after ${host.plugin.settings.staleDays} days without a date.` });
    const row = page.createDiv({ cls: "th-foot" });
    button(row, "rev-back", { label: "Go to Today", primary: true, onClick: () => host.go("today") });
    if (skipped > 0) {
      button(row, "rev-again", { label: `Go through ${skipped} skipped`, onClick: () => {
        this.passed.clear();
        host.refresh();
      } });
    }
  }

  private renderHead(page: HTMLElement, count: number, one: boolean): void {
    const { host } = this;
    const head = page.createDiv({ cls: "th-rev-head" });
    const words = head.createDiv();
    words.createEl("h3", { text: `${count} old ${count === 1 ? "task" : "tasks"} to decide` });
    words.createEl("p", { cls: "th-hint", text: "Stop whenever you like. What's left waits here, off your board." });
    const pick = head.createDiv({ cls: "th-rev-modes", attr: { role: "group", "aria-label": "How to go through them" } });
    for (const [key, label, icon, single] of [["all", "All in a list", "list", false], ["one", "One at a time", "square-check", true]] as const) {
      button(pick, `rev-mode-${key}`, { label, icon, soft: true, onClick: () => {
        const rest = host.plugin.settings.folded.filter((k) => k !== ONE);
        host.plugin.settings = { ...host.plugin.settings, folded: single ? [...rest, ONE] : rest };
        void host.plugin.saveStats();
        host.refresh();
      } }).setAttr("aria-pressed", String(one === single));
    }
  }

  /** Everything that waits. Tick some, or a whole note, and give them one verdict. */
  private renderAll(page: HTMLElement, waiting: readonly Task[], today: string): void {
    const { host } = this;
    const here = new Set(waiting.map((t) => t.id));
    for (const id of this.chosen) if (!here.has(id)) this.chosen.delete(id);

    const bar = page.createDiv({ cls: "th-rev-bar" });
    const all = bar.createEl("label", { cls: "th-rev-pick" });
    const allBox = all.createEl("input", { type: "checkbox", attr: { "data-fk": "rev-all" } });
    const count = all.createSpan({ attr: { "aria-live": "polite" } });
    const verdicts = bar.createDiv({ cls: "th-verdicts" });
    const buttons = VERDICTS.map((v) => {
      const b = button(verdicts, `rev-all-${v.key}`, { label: v.label, soft: true, onClick: () => this.decide(waiting.filter((t) => this.chosen.has(t.id)), v) });
      b.title = v.hint;
      return b;
    });

    const boxes: { box: HTMLInputElement; tasks: readonly Task[] }[] = [];
    const paint = (): void => {
      for (const { box, tasks } of boxes) {
        const on = tasks.filter((t) => this.chosen.has(t.id)).length;
        box.checked = on === tasks.length;
        box.indeterminate = on > 0 && on < tasks.length;
      }
      const n = this.chosen.size;
      count.setText(n === 0 ? "Choose all" : `${n} chosen`);
      for (const b of buttons) b.disabled = n === 0;
      bar.toggleClass("is-empty", n === 0);
    };
    const follow = (box: HTMLInputElement, tasks: readonly Task[]): void => {
      boxes.push({ box, tasks });
      box.addEventListener("change", () => {
        for (const t of tasks) if (box.checked) this.chosen.add(t.id);
        else this.chosen.delete(t.id);
        paint();
      });
    };
    follow(allBox, waiting);

    const notes = new Map<string, Task[]>();
    for (const t of waiting) notes.set(t.path, [...(notes.get(t.path) ?? []), t]);
    for (const [path, tasks] of notes) {
      const first = tasks[0];
      if (!first) continue;
      const sec = page.createEl("section", { cls: "th-box is-open" });
      const h = sec.createEl("h4", { cls: "th-box-head" }).createEl("label", { cls: "th-rev-pick" });
      follow(h.createEl("input", { type: "checkbox", attr: { "data-fk": `rev-note-${path}`, "aria-label": `Choose all ${tasks.length} from ${first.sourceName}` } }), tasks);
      h.createSpan({ text: first.project !== null && first.project !== first.sourceName ? `${first.project} › ${first.sourceName}` : first.sourceName });
      h.createSpan({ cls: "th-count", text: String(tasks.length) });
      const ul = sec.createEl("ul", { cls: "th-rows" });
      for (const t of tasks) {
        const line = ul.createEl("li", { cls: "th-row th-rev-row" }).createDiv({ cls: "th-line" });
        const pick = line.createEl("label", { cls: "th-rev-pick" });
        follow(pick.createEl("input", { type: "checkbox", attr: { "data-fk": `rev-pick-${t.id}` } }), [t]);
        pick.createSpan({ text: t.title });
        line.createSpan({ cls: "th-fact", text: `${daysBetween(t.bornOn, today)}d`, attr: { title: `Written ${formatDate(t.bornOn)}` } });
        const side = line.createDiv({ cls: "th-row-side" });
        kindMark(side, host, t);
        for (const [key, icon] of [["today", "sun"], ["done", "check"], ["drop", "x"]] as const) {
          const v = VERDICTS.find((x) => x.key === key);
          if (v) button(side, `rev-${key}-${t.id}`, { label: v.label, icon, iconOnly: true, onClick: () => this.decide([t], v) }, `${v.label}: ${t.title}`).title = `${v.label}: ${v.hint}`;
        }
        button(side, `rev-more-${t.id}`, { label: "More", icon: "more-horizontal", iconOnly: true, onClick: (at) => openMoveMenu(host, t, at) }, `More for “${t.title}”`).addClass("th-rev-more");
      }
    }
    paint();
  }

  private renderOne(page: HTMLElement, t: Task, waiting: readonly Task[], today: string): void {
    const { host } = this;
    const card = page.createDiv({ cls: "th-decide" });
    const head = card.createDiv({ cls: "th-decide-head" });
    kindMark(head, host, t);
    const title = head.createEl("button", { cls: "th-decide-title", text: t.title, attr: { type: "button", title: `Open ${t.sourceName}`, "data-fk": "rev-open" } });
    title.addEventListener("click", () => void host.plugin.openTask(t, false));
    const age = daysBetween(t.bornOn, today);
    card.createEl("p", { cls: "th-hint", text: [`Written ${formatDate(t.bornOn)}, ${age} days ago`, t.project ?? t.sourceName].join(" · ") });

    const row = card.createDiv({ cls: "th-verdicts" });
    VERDICTS.forEach((v, i) => {
      const b = button(row, `rev-${v.key}`, { label: v.label, soft: true, onClick: () => this.decide([t], v) });
      b.setAttr("title", v.hint);
      b.setAttr("aria-keyshortcuts", String(i + 1));
      b.createEl("kbd", { cls: "th-key", text: String(i + 1), attr: { "aria-hidden": "true" } });
    });
    button(row, "rev-move", { label: "More", icon: "more-horizontal", iconOnly: true, onClick: (at) => openMoveMenu(host, t, at) });
    button(row, "rev-skip", { label: "Skip", onClick: () => this.skip(t) });

    const drop = VERDICTS.find((v) => v.key === "drop");
    if (!drop) return;
    const key = similarKey(t.title);
    const alike = waiting.filter((x) => similarKey(x.title) === key);
    const sameNote = waiting.filter((x) => x.path === t.path);
    if (alike.length < 2 && sameNote.length < 2) return;
    const bulk = page.createDiv({ cls: "th-foot" });
    if (alike.length > 1) button(bulk, "rev-alike", { label: `Drop all ${alike.length} written like this`, onClick: () => this.decide(alike, drop) });
    if (sameNote.length > 1) button(bulk, "rev-note", { label: `Drop all ${sameNote.length} from ${t.sourceName}`, onClick: () => this.decide(sameNote, drop) });
    if (alike.length > 2) page.createEl("p", { cls: "th-hint", text: "Something you write this often is a routine, not a task. Give it a fixed day instead." });
  }

  /** Someday, your own lists, then Ignored: closed until you open one. */
  private renderLists(page: HTMLElement, parked: readonly Task[], today: string): void {
    if (parked.length === 0) return;
    const { host } = this;
    const groups = new Map<string, Task[]>();
    for (const name of [SOMEDAY, ...host.plugin.settings.lists]) groups.set(name, []);
    for (const t of parked) {
      const name = t.list ?? SOMEDAY;
      const g = groups.get(name);
      if (g) g.push(t);
      else groups.set(name, [t]);
    }
    const ignored = groups.get(IGNORED);
    groups.delete(IGNORED);
    if (ignored) groups.set(IGNORED, ignored);

    const sec = page.createEl("section", { cls: "th-box is-open", attr: { "aria-labelledby": "th-lists-h" } });
    sec.createEl("h3", { cls: "th-box-head", text: "Lists", attr: { id: "th-lists-h" } });
    for (const [name, tasks] of groups) {
      if (tasks.length === 0) continue;
      const open = this.openLists.has(name);
      const toggle = button(sec.createDiv({ cls: "th-list-head" }), `list-${name}`, {
        label: `${name}  ${tasks.length}`,
        icon: open ? "chevron-down" : "chevron-right",
        onClick: () => {
          if (open) this.openLists.delete(name);
          else this.openLists.add(name);
          host.refresh();
        },
      });
      toggle.setAttr("aria-expanded", String(open));
      if (!open) continue;
      const ul = sec.createEl("ul", { cls: "th-rows" });
      for (const t of tasks) {
        renderRow(ul, host, t, today, [
          { key: "back", label: "Do today", icon: "sun", onClick: () => setStatus(host, t, "now", "Added to today") },
          moreAction(host, t),
        ]);
      }
    }
  }
}
