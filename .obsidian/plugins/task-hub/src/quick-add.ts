import { Modal, type App } from "obsidian";
import { PRIORITIES, PRIORITY_CYCLE, type Priority } from "./model";

export class QuickAddModal extends Modal {
  constructor(app: App, private readonly onSubmit: (text: string, priority: Priority) => Promise<void>) {
    super(app);
  }

  override onOpen(): void {
    this.titleEl.setText("Add a task");
    const form = this.contentEl.createEl("form", { cls: "th-quick" });

    const textLabel = form.createEl("label", { cls: "th-quick-field" });
    textLabel.createSpan({ text: "What needs doing?" });
    const input = textLabel.createEl("input", { type: "text", attr: { name: "task", autocomplete: "off", placeholder: "Call the bank about the loan…", required: "true", "aria-describedby": "th-quick-err" } });

    const priLabel = form.createEl("label", { cls: "th-quick-field" });
    priLabel.createSpan({ text: "Priority" });
    const select = priLabel.createEl("select", { attr: { name: "priority" } });
    for (const p of PRIORITY_CYCLE) select.createEl("option", { value: p, text: PRIORITIES[p].label });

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
      const priority = PRIORITY_CYCLE.find((p) => p === select.value) ?? "none";
      submit.disabled = true;
      void this.onSubmit(text, priority)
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
