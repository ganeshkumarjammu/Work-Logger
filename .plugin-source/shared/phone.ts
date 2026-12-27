import { Platform, type Plugin } from "obsidian";

/** On a phone the keyboard slides up after you tap a field. Once it's there, the field you're typing in is brought back into sight. */
export function keepTypingInSight(plugin: Plugin): void {
  if (!Platform.isPhone) return;
  plugin.registerDomEvent(document, "focusin", (e: FocusEvent) => {
    const field = e.target;
    if (!(field instanceof HTMLElement) || !field.matches("input, textarea") || !field.closest(".modal .vk-box")) return;
    window.setTimeout(() => {
      if (field.isConnected && field === document.activeElement) field.scrollIntoView({ block: "nearest" });
    }, 350);
  });
}
