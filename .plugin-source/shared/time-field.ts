import { clockOf, isTime, normalizeTime, shiftTime } from "./clock";

let count = 0;
export const nextId = (base: string): string => `vk-${base}-${++count}`;

export interface TimeField {
  input: HTMLInputElement;
  /** As typed, tidied: "930" is "09:30". Empty when nothing is written. */
  value: () => string;
  set: (v: string) => void;
  setError: (message: string | null) => void;
}

/**
 * One time of day: a box you can type in, with − and + beside it. Arrow keys move a minute, with Shift 15; the buttons 5.
 * Used instead of the browser's own time box, which is fiddly and changes with the computer's language.
 */
export function timeField(parent: HTMLElement, o: { label: string; name: string; value: string; optional?: boolean; onChange?: () => void }): TimeField {
  const wrap = parent.createDiv({ cls: "vk-time" });
  const id = nextId("time");
  const labelId = `${id}-label`;
  const errId = `${id}-err`;
  const head = wrap.createDiv({ cls: "vk-time-head" });
  head.createEl("label", { text: o.label, attr: { for: id, id: labelId } });
  const link = head.createEl("button", { cls: "vk-text-btn", attr: { type: "button" } });
  const box = wrap.createDiv({ cls: "vk-time-box", attr: { role: "group", "aria-labelledby": labelId } });
  const minus = box.createEl("button", { text: "−", attr: { type: "button", "aria-label": `${o.label}: 5 minutes earlier` } });
  const input = box.createEl("input", { type: "text", attr: { id, name: o.name, inputmode: "numeric", autocomplete: "off", spellcheck: "false", maxlength: "8", placeholder: o.optional ? "optional" : "--:--", "aria-describedby": errId } });
  const plus = box.createEl("button", { text: "+", attr: { type: "button", "aria-label": `${o.label}: 5 minutes later` } });
  const err = wrap.createEl("p", { cls: "vk-err", attr: { id: errId, role: "alert" } });

  /** One small button: "Now", or "Clear" once an optional time is filled in. */
  const paint = (): void => {
    const clear = o.optional === true && input.value.trim() !== "";
    link.setText(clear ? "Clear" : "Now");
    link.setAttr("aria-label", clear ? `Clear ${o.label}` : `${o.label}: set to now`);
  };
  const set = (v: string): void => {
    input.value = v;
    paint();
    o.onChange?.();
  };
  const step = (by: number): void => {
    const now = normalizeTime(input.value);
    set(isTime(now) ? shiftTime(now, by) : clockOf(Date.now()));
  };
  input.value = o.value;
  minus.addEventListener("click", () => step(-5));
  plus.addEventListener("click", () => step(5));
  link.addEventListener("click", () => {
    set(o.optional === true && input.value.trim() !== "" ? "" : clockOf(Date.now()));
    input.focus();
  });
  input.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    step((e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 15 : 1));
  });
  input.addEventListener("focus", () => input.select());
  input.addEventListener("blur", () => {
    const tidy = normalizeTime(input.value);
    if (tidy !== input.value) set(tidy);
  });
  input.addEventListener("input", () => {
    paint();
    o.onChange?.();
  });
  paint();
  return {
    input,
    value: () => normalizeTime(input.value),
    set,
    setError: (message) => {
      err.setText(message ?? "");
      if (message) input.setAttr("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    },
  };
}

/** A row of choices where exactly one is on. Real radio buttons, so the arrow keys work. */
export function choices<T extends string>(parent: HTMLElement, o: { label: string; /** For screen readers only. */ hideLabel?: boolean; options: readonly { value: T; label: string }[]; value: T; onChange: (v: T) => void }): (v: T) => void {
  const set = parent.createEl("fieldset", { cls: "vk-choices" });
  set.createEl("legend", { text: o.label, ...(o.hideLabel ? { cls: "vk-sr" } : {}) });
  const row = set.createDiv({ cls: "vk-choices-row" });
  const name = nextId("choice");
  const inputs = o.options.map((x) => {
    const label = row.createEl("label");
    const input = label.createEl("input", { type: "radio", attr: { name, value: x.value } });
    input.checked = x.value === o.value;
    label.createSpan({ text: x.label });
    input.addEventListener("change", () => {
      if (input.checked) o.onChange(x.value);
    });
    return { input, value: x.value };
  });
  return (v) => {
    for (const i of inputs) i.input.checked = i.value === v;
  };
}
