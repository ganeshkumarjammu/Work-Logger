import { Modal, type App } from "obsidian";
import { openPicker } from "./date-pick";
import { todayIso } from "./ui";
import { PRIORITIES, PRIORITY_CYCLE, type NewProject, type NewTask } from "./model";

const NO_PROJECT = "";

export class QuickAddModal extends Modal {
  constructor(
    app: App,
    private readonly projects: readonly string[],
    private readonly defaultKind: NewTask["kind"],
    private readonly onSubmit: (task: NewTask) => Promise<void>,
    private readonly defaultProject: string | null = null,
  ) {
    super(app);
  }

  override onOpen(): void {
    this.titleEl.setText("Add a task");
    const form = this.contentEl.createEl("form", { cls: "th-quick" });

    const textLabel = form.createDiv({ cls: "vk-box" }).createEl("label", { cls: "th-quick-field" });
    textLabel.createSpan({ text: "What needs doing?" });
    const input = textLabel.createEl("input", { type: "text", attr: { name: "task", autocomplete: "off", placeholder: "Call the bank about the loan…", required: "true", "aria-describedby": "th-quick-err" } });

    const kinds = form.createDiv({ cls: "vk-box th-quick-pair" });
    const priLabel = kinds.createEl("label", { cls: "th-quick-field" });
    priLabel.createSpan({ text: "Priority" });
    const select = priLabel.createEl("select", { attr: { name: "priority" } });
    const abcd: Record<string, string> = { none: "B · Should do (default)", high: "A · Must do", medium: "B · Should do", low: "C · Nice to do" };
    for (const p of PRIORITY_CYCLE) select.createEl("option", { value: p, text: abcd[p] ?? PRIORITIES[p].label });

    const projLabel = kinds.createEl("label", { cls: "th-quick-field" });
    projLabel.createSpan({ text: "Project" });
    const proj = projLabel.createEl("select", { attr: { name: "project" } });
    proj.createEl("option", { value: NO_PROJECT, text: "No project" });
    for (const p of [...this.projects].sort((a, b) => a.localeCompare(b))) proj.createEl("option", { value: p, text: p });
    if (this.defaultProject && this.projects.includes(this.defaultProject)) proj.value = this.defaultProject;

    const dates = form.createDiv({ cls: "vk-box th-quick-pair" });
    const dateField = (label: string, attr: Record<string, string>): HTMLInputElement => {
      const wrap = dates.createEl("label", { cls: "th-quick-field" });
      wrap.createSpan({ text: label });
      const field = wrap.createEl("input", { type: "date", attr });
      field.addEventListener("click", () => openPicker(field));
      return field;
    };
    const plan = dateField("Do it on (optional)", { name: "day", min: todayIso() });
    const due = dateField("Deadline (optional)", { name: "deadline" });

    const kindLabel = form.createDiv({ cls: "vk-box" }).createEl("label", { cls: "th-quick-field" });
    kindLabel.createSpan({ text: "Create as" });
    const kind = kindLabel.createEl("select", { attr: { name: "kind" } });
    kind.createEl("option", { value: "note", text: "Task note (full template)" });
    kind.createEl("option", { value: "line", text: "Single checkbox line" });
    kind.value = this.defaultKind;

    const err = form.createEl("p", { cls: "th-quick-err", attr: { id: "th-quick-err", role: "alert" } });
    const submit = form.createEl("button", { type: "submit", text: "Add task", cls: "mod-cta" });

    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) {
        err.setText("Write the task first.");
        input.setAttr("aria-invalid", "true");
        input.focus();
        return;
      }
      if (plan.value && plan.value < todayIso()) {
        err.setText("The day to do it is over. Pick today or later.");
        plan.focus();
        return;
      }
      const task: NewTask = {
        scheduled: plan.value || null,
        text,
        priority: PRIORITY_CYCLE.find((p) => p === select.value) ?? "none",
        project: proj.value === NO_PROJECT ? null : proj.value,
        deadline: /^\d{4}-\d{2}-\d{2}$/.test(due.value) ? due.value : null,
        kind: kind.value === "line" ? "line" : "note",
      };
      submit.disabled = true;
      void this.onSubmit(task)
        .then(() => this.close())
        .catch((e2: unknown) => {
          err.setText(`Could not add the task: ${e2 instanceof Error ? e2.message : String(e2)}`);
          submit.disabled = false;
        });
    });
    window.setTimeout(() => input.focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}

/** Name, finish line, first step: the three things a project needs to be real. */
export class NewProjectModal extends Modal {
  constructor(app: App, private readonly onSubmit: (p: NewProject) => Promise<void>) {
    super(app);
  }

  override onOpen(): void {
    this.titleEl.setText("New project");
    const form = this.contentEl.createEl("form", { cls: "th-quick" });
    const box = form.createDiv({ cls: "vk-box" });
    const field = (label: string, placeholder: string, required: boolean): HTMLInputElement => {
      const wrap = box.createEl("label", { cls: "th-quick-field" });
      wrap.createSpan({ text: label });
      const attr: Record<string, string> = { autocomplete: "off", placeholder };
      if (required) {
        attr["required"] = "true";
        attr["aria-describedby"] = "th-proj-err";
      }
      return wrap.createEl("input", { type: "text", attr });
    };
    const name = field("Project name", "Ship portfolio site (Dec 2026)", true);
    const doneWhen = field("Done when (the finish line)", "Site is live and linked from my CV", false);
    const first = field("First todo", "Pick a theme", false);
    const err = form.createEl("p", { cls: "th-quick-err", attr: { id: "th-proj-err", role: "alert" } });
    const submit = form.createEl("button", { type: "submit", text: "Create project", cls: "mod-cta" });

    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      if (!name.value.trim()) {
        err.setText("Name the project first.");
        name.setAttr("aria-invalid", "true");
        name.focus();
        return;
      }
      submit.disabled = true;
      void this.onSubmit({ name: name.value, doneWhen: doneWhen.value, firstTodo: first.value })
        .then(() => this.close())
        .catch((e2: unknown) => {
          err.setText(e2 instanceof Error ? e2.message : String(e2));
          submit.disabled = false;
        });
    });
    window.setTimeout(() => name.focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
