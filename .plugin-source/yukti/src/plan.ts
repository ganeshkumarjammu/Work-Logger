import { Notice } from "obsidian";
import { FIX_FOR, SLIP_REASONS, addDays, dayOf, notToday, pace, pattern, suggestions, todayTasks, type SlipReason } from "./insight";
import type { Task, TaskPatch } from "./model";
import { applyAll, renderLoad } from "./today";
import { foldSection, button, renderAddBox, renderRow, todayIso, type PaneHost } from "./ui";

/** Five minutes at night: why things slipped, one correction, three tasks for tomorrow. */
export class PlanPane {
  /** Reason per slipped task, by title: ids hold line numbers, which can move. */
  private readonly slips = new Map<string, SlipReason>();
  private readonly reasons = new Map<string, SlipReason>();
  private correction: string | null = null;
  private saving = false;

  constructor(private readonly host: PaneHost) {}

  render(root: HTMLElement, all: readonly Task[]): void {
    const { host } = this;
    const { settings: s, dayLog } = host.plugin;
    const today = todayIso();
    const tomorrow = addDays(today, 1);
    const saved = dayLog.entries.find((e) => e.date === today);
    this.correction ??= saved?.correction ?? "";

    const page = root.createDiv({ cls: "th-page" });
    this.renderClose(page, todayTasks(all, today, s.staleDays), today, tomorrow);

    const fix = page.createEl("section", { attr: { "aria-labelledby": "th-fix-h" } });
    fix.createEl("h3", { text: "What will you do differently?", attr: { id: "th-fix-h" } });
    const pat = pattern(dayLog.entries, today, 14);
    const reason = [...this.slips.values()].find((r) => r !== "no reason given") ?? pat.topReason;
    fix.createEl("p", { cls: "th-hint", text: reason ? `When it's “${reason}”: ${FIX_FOR[reason]}` : "One small action. You'll see it on Today in the morning." });
    const label = fix.createEl("label", { cls: "th-addbox-field" });
    label.createSpan({ cls: "th-sr-only", text: "Correction for tomorrow" });
    const input = label.createEl("input", { type: "text", attr: { placeholder: "e.g. Open the report before checking my phone", autocomplete: "off", "data-fk": "correction" } });
    input.value = this.correction;
    input.addEventListener("input", () => {
      this.correction = input.value;
    });

    this.renderPicks(page, all, today, tomorrow);

    const foot = page.createDiv({ cls: "th-foot" });
    const save = button(foot, "plan-save", { label: "Save plan", primary: true, onClick: () => void this.save(all, today) });
    save.disabled = this.saving;
    button(foot, "plan-back", { label: "Back to Today", onClick: () => host.go("today") });
  }

  private renderClose(page: HTMLElement, left: readonly Task[], today: string, tomorrow: string): void {
    const { host } = this;
    const sec = foldSection(page, host, { key: "plan-close", tone: "now", title: "Close today", count: left.length > 0 ? `${left.length} left` : "" });
    if (left.length === 0) {
      sec.createEl("p", { cls: "th-empty", text: "Nothing left open from today." });
      return;
    }
    sec.createEl("p", { cls: "th-hint", text: "Tick what you finished. For the rest, name what stopped you, then move it." });
    const ul = sec.createEl("ul", { cls: "th-rows" });
    const limit = host.plugin.settings.wipLimit;
    for (const t of left.slice(0, limit)) {
      const move = (label: string, patch: TaskPatch): void => {
        const reason = this.reasons.get(t.title) ?? "no reason given";
        void host.act(`${label}: ${t.title}`, async () => {
          const undo = await host.plugin.apply(t, patch);
          if (!undo) return null;
          this.slips.set(t.title, reason);
          return async () => {
            this.slips.delete(t.title);
            await undo();
          };
        });
      };
      const row = renderRow(ul, host, t, today, [
        { key: "tmr", label: "Tomorrow", icon: "arrow-right", onClick: () => move("Tomorrow", { status: "open", scheduled: tomorrow }) },
        { key: "back", label: "Put back", icon: "corner-up-left", onClick: () => move("Put back", notToday(t, today)) },
      ], { inline: true });
      const wrap = createEl("label", { cls: "th-field" });
      wrap.createSpan({ cls: "th-sr-only", text: `What stopped “${t.title}”?` });
      const sel = wrap.createEl("select", { cls: "dropdown", attr: { "data-fk": `why-${t.id}` } });
      sel.createEl("option", { value: "", text: "Why not?" });
      for (const r of SLIP_REASONS) sel.createEl("option", { value: r, text: r.charAt(0).toUpperCase() + r.slice(1) });
      sel.value = this.reasons.get(t.title) ?? "";
      sel.addEventListener("change", () => {
        const r = SLIP_REASONS.find((x) => x === sel.value);
        if (r) this.reasons.set(t.title, r);
        else this.reasons.delete(t.title);
      });
      row.side.prepend(wrap);
    }
    // Started long ago and never planned for today: clearing them isn't a slip, so it isn't logged as one.
    const rest = left.slice(limit);
    if (rest.length === 0) return;
    const box = sec.createDiv({ cls: "th-rest th-parked" });
    box.createSpan({ cls: "th-hint", text: `${rest.length} more started or due earlier.` });
    button(box, "plan-clear", { label: "Put them all back", onClick: () => void host.act(`Put back ${rest.length} tasks`, () => applyAll(host, rest, (t) => notToday(t, today))) });
  }

  private renderPicks(page: HTMLElement, all: readonly Task[], today: string, tomorrow: string): void {
    const { host } = this;
    const { settings: s } = host.plugin;
    const picked = all.filter((t) => t.status === "open" && dayOf(t) === tomorrow);
    const sec = foldSection(page, host, { key: "plan-tomorrow", tone: "doing", title: "Tomorrow", count: picked.length > 0 ? `${picked.length} picked` : "" });
    if (picked.length === 0) {
      sec.createEl("p", { cls: "th-empty", text: `Pick up to ${s.wipLimit}. The first should be the one you'd rather avoid.` });
    } else {
      renderLoad(sec, host, picked, pace(all), "tomorrow");
      const ul = sec.createEl("ul", { cls: "th-rows" });
      for (const t of picked) {
        renderRow(ul, host, t, today, [{ key: "unpick", label: "Remove", icon: "x", onClick: () => void host.act(`Removed from tomorrow: ${t.title}`, () => host.plugin.apply(t, { scheduled: t.due === tomorrow ? addDays(tomorrow, 1) : null })) }], { inline: true });
      }
      if (picked.length > s.wipLimit) sec.createEl("p", { cls: "th-warn", text: `${picked.length} is more than your limit of ${s.wipLimit}. Remove some.` });
    }
    renderAddBox(sec, "add-tomorrow", "Add a task…", "Add a task", (text, day) => host.plugin.addForDay(text, day), tomorrow);
    if (picked.length >= s.wipLimit) return;
    const picks = suggestions(all, today, s.staleDays, 5 + picked.length).filter((t) => dayOf(t) !== tomorrow).slice(0, 5);
    if (picks.length === 0) return;
    sec.createEl("h4", { text: "Or choose from your open tasks" });
    const ul = sec.createEl("ul", { cls: "th-rows" });
    for (const t of picks) {
      renderRow(ul, host, t, today, [{ key: "pick", label: "Do tomorrow", icon: "plus", onClick: () => void host.act(`Tomorrow: ${t.title}`, () => host.plugin.apply(t, { scheduled: tomorrow })) }], { inline: true });
    }
  }

  private async save(all: readonly Task[], today: string): Promise<void> {
    const { host } = this;
    this.saving = true;
    host.refresh();
    try {
      const { dayLog } = host.plugin;
      const before = dayLog.entries.find((e) => e.date === today);
      await dayLog.save({
        date: today,
        done: all.filter((t) => t.status === "done" && t.completedOn === today).length,
        slipped: [...(before?.slipped ?? []), ...this.slips.values()],
        correction: (this.correction ?? "").trim(),
        // Written once, with the plan. A total from before the Focus Log stays.
        focus: host.plugin.focusDays().find((e) => e.date === today)?.focus ?? 0,
      });
      this.slips.clear();
      this.reasons.clear();
      this.correction = null;
      new Notice(`Plan saved in ${dayLog.path()}`);
      host.go("today");
    } catch (err) {
      new Notice(`Could not save the plan: ${err instanceof Error ? err.message : String(err)}. Try again.`);
    } finally {
      this.saving = false;
      host.refresh();
    }
  }
}
