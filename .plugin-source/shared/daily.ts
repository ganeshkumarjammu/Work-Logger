import { TFile, TFolder, moment, normalizePath, type App } from "obsidian";

/** Where daily notes live. Empty = ask Periodic Notes, then Obsidian's own Daily notes. */
export interface DailySettings {
  dailyFolder: string;
  dailyFormat: string;
  dailyHeading: string;
}

export interface DailyConfig {
  folder: string;
  format: string;
  template: string;
  source: string;
}

type Obj = Record<string, unknown>;
export const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const text = (x: unknown): string => (typeof x === "string" ? x.trim() : "");

const FALLBACK: DailyConfig = { folder: "", format: "YYYY-MM-DD", template: "", source: "the default" };

/** Another installed and enabled plugin, untyped: check before use. */
export function otherPlugin(app: App, id: string): unknown {
  const registry: unknown = Reflect.get(app, "plugins");
  const plugins = isObj(registry) ? registry["plugins"] : undefined;
  return isObj(plugins) ? plugins[id] : undefined;
}

/** The data a plugin left behind under its old id, or null when it isn't there or isn't ours. */
export async function oldData(app: App, id: string, keys: readonly string[]): Promise<unknown> {
  const path = `${app.vault.configDir}/plugins/${id}/data.json`;
  try {
    if (!(await app.vault.adapter.exists(path))) return null;
    const raw: unknown = JSON.parse(await app.vault.adapter.read(path));
    return isObj(raw) && keys.every((k) => k in raw) ? raw : null;
  } catch {
    return null;
  }
}

export function otherSettings(app: App, id: string): Obj | null {
  const p = otherPlugin(app, id);
  const s = isObj(p) ? p["settings"] : null;
  return isObj(s) ? s : null;
}

const read = (raw: unknown, source: string): DailyConfig | null =>
  isObj(raw) ? { folder: text(raw["folder"]), format: text(raw["format"]) || FALLBACK.format, template: text(raw["template"]), source } : null;

function fromPlugins(app: App): DailyConfig {
  const periodic = otherSettings(app, "periodic-notes")?.["daily"];
  if (isObj(periodic) && periodic["enabled"] === true) {
    const cfg = read(periodic, "Periodic Notes");
    if (cfg) return cfg;
  }
  const core: unknown = Reflect.get(app, "internalPlugins");
  const get = isObj(core) ? core["getPluginById"] : null;
  if (typeof get === "function") {
    const daily: unknown = Reflect.apply(get, core, ["daily-notes"]);
    const instance = isObj(daily) && daily["enabled"] !== false ? daily["instance"] : null;
    const cfg = read(isObj(instance) ? instance["options"] : null, "Daily notes");
    if (cfg) return cfg;
  }
  return FALLBACK;
}

export function dailyConfig(app: App, s: DailySettings): DailyConfig {
  const cfg = fromPlugins(app);
  const folder = s.dailyFolder.replace(/^\/+|\/+$/g, "");
  const own = folder !== "" || s.dailyFormat !== "";
  return { ...cfg, folder: folder || cfg.folder, format: s.dailyFormat || cfg.format, source: own ? "this plugin's setting" : cfg.source };
}

export function dailyPath(app: App, s: DailySettings, day: number): string {
  const cfg = dailyConfig(app, s);
  return normalizePath(`${cfg.folder ? `${cfg.folder}/` : ""}${moment(day).format(cfg.format)}.md`);
}

async function ensureFolder(app: App, path: string): Promise<TFolder | null> {
  if (!path) return null;
  if (!app.vault.getAbstractFileByPath(path)) await app.vault.createFolder(path);
  const f = app.vault.getAbstractFileByPath(path);
  return f instanceof TFolder ? f : null;
}

function templateFile(app: App, template: string): TFile | null {
  if (!template) return null;
  const f = app.vault.getAbstractFileByPath(normalizePath(template.endsWith(".md") ? template : `${template}.md`));
  return f instanceof TFile ? f : null;
}

async function withTemplater(app: App, tpl: TFile, folder: TFolder | null, name: string): Promise<TFile | null> {
  const plugin = otherPlugin(app, "templater-obsidian");
  const templater = isObj(plugin) ? plugin["templater"] : null;
  const make = isObj(templater) ? templater["create_new_note_from_template"] : null;
  if (typeof make !== "function") return null;
  const made: unknown = await Reflect.apply(make, templater, [tpl, folder ?? app.vault.getRoot(), name, false]);
  return made instanceof TFile ? made : null;
}

/** That day's note, made from your own daily template if it isn't there yet. */
export async function getDailyNote(app: App, s: DailySettings, day: number): Promise<TFile> {
  const cfg = dailyConfig(app, s);
  const path = dailyPath(app, s, day);
  const existing = app.vault.getAbstractFileByPath(path);
  if (existing instanceof TFile) return existing;
  const folder = await ensureFolder(app, path.split("/").slice(0, -1).join("/"));
  const name = path.split("/").pop()?.replace(/\.md$/, "") ?? "";
  const tpl = templateFile(app, cfg.template);
  if (!tpl) return app.vault.create(path, `${s.dailyHeading}\n- \n`);
  const m = moment(day);
  const fill = (t: string): string =>
    t
      .replace(/{{\s*yesterday\s*}}/gi, () => m.clone().subtract(1, "day").format(cfg.format))
      .replace(/{{\s*tomorrow\s*}}/gi, () => m.clone().add(1, "day").format(cfg.format))
      .replace(/{{\s*date(?::([^}]+?))?\s*}}/g, (_s, f: string | undefined) => m.format(f?.trim() || "YYYY-MM-DD"))
      .replace(/{{\s*time(?::([^}]+?))?\s*}}/g, (_s, f: string | undefined) => m.format(f?.trim() || "HH:mm"))
      .replace(/{{\s*title\s*}}/g, () => name);
  const raw = await app.vault.read(tpl);
  // Templater only for templates that use its <% %> codes; {{date}} codes are filled for the note's own day.
  if (raw.includes("<%")) {
    const made = await withTemplater(app, tpl, folder, name);
    if (made) {
      await app.vault.process(made, fill);
      return made;
    }
  }
  return app.vault.create(path, fill(raw));
}

/** Headings in your daily template, to pick from in settings. Ones built from codes are left out. */
export function templateHeadings(app: App, s: DailySettings): string[] {
  const tpl = templateFile(app, dailyConfig(app, s).template);
  const all = tpl ? (app.metadataCache.getFileCache(tpl)?.headings ?? []) : [];
  return all.filter((h) => !/{{|<%/.test(h.heading)).map((h) => `${"#".repeat(h.level)} ${h.heading}`);
}
