import { Modal, type App } from "obsidian";

/** A yes/no question before anything is removed from a note. Focus starts on Cancel, the safe choice. */
export class ConfirmModal extends Modal {
  private decided = false;

  constructor(
    app: App,
    private readonly heading: string,
    private readonly body: string,
    private readonly confirmText: string,
    private readonly onConfirm: () => void,
  ) {
    super(app);
  }

  override onOpen(): void {
    this.titleEl.setText(this.heading);
    this.contentEl.createEl("p", { text: this.body });
    const row = this.contentEl.createDiv({ cls: "modal-button-container" });
    const cancel = row.createEl("button", { text: "Cancel" });
    cancel.addEventListener("click", () => this.close());
    const ok = row.createEl("button", { text: this.confirmText, cls: "mod-warning" });
    ok.addEventListener("click", () => {
      this.decided = true;
      this.close();
    });
    window.setTimeout(() => cancel.focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
    if (this.decided) this.onConfirm();
  }
}
