// A tiny stand-in for Obsidian: a vault in memory, enough to run the real plugin under plain node.
// @ts-expect-error no types installed for it here.
import momentLib from "../node_modules/moment/moment.js";
export const moment = momentLib;

const el = (): any => new Proxy(function () {}, { get: (t: any, k) => (k in t ? t[k] : k === "dataset" ? (t.dataset = {}) : k === "parentElement" || k === "textContent" ? null : k === Symbol.toPrimitive ? () => "" : (t[k] = () => (k === "getAttribute" || k === "querySelector" ? null : el()))), set: (t: any, k, v) => ((t[k] = v), true) });
(globalThis as any).window = { setInterval: () => 0, clearInterval: () => 0, setTimeout: (f: any, ms: number) => setTimeout(f, ms) };
(globalThis as any).document = { body: el() };
(globalThis as any).HTMLElement = class {};

export const notices: string[] = [];
export class Notice { constructor(m: string) { notices.push(m); } }
export const Platform = { isDesktop: true, isMobile: false, isPhone: false, isMacOS: false };
export class TFile { path = ""; basename = ""; stat = { mtime: 0 }; parent = { path: "/" }; data = ""; }
export class TFolder { constructor(public path: string) {} }
export class ItemView {}
export class Component {}
export class Modal { static last: any; contentEl = el(); titleEl = el(); modalEl = el(); constructor(public app: any) {} open() { Modal.last = this; } close() { (this as any).onClose?.(); } }
export class FuzzySuggestModal extends Modal { setPlaceholder() {} setInstructions() {} }
export class PluginSettingTab { constructor(public app: any) {} }
export class Setting {}
export class Menu {}
export const MarkdownRenderer = { render: async () => {} };
export const setIcon = () => {};
export const setTooltip = () => {};
export const normalizePath = (p: string) => p.replace(/\/+/g, "/");
export class Plugin {
  saved: any = null;
  commands: any[] = [];
  constructor(public app: any, public manifest: any) {}
  addSettingTab() {} addRibbonIcon() { return el(); } addStatusBarItem() { return el(); } addCommand(c: any) { this.commands.push(c); }
  register() {} registerEvent() {} registerDomEvent() {} registerInterval() {}
  async loadData() { return this.saved; } async saveData(d: any) { this.saved = JSON.parse(JSON.stringify(d)); }
}

export function makeApp(files: Record<string, string>, plugins: Record<string, unknown> = {}): any {
  const all = new Map<string, any>();
  const folders = new Set<string>();
  const front = new Map<string, any>();
  const add = (path: string, data: string) => { const f = new TFile(); f.path = path; f.basename = path.split("/").pop()!.replace(/\.md$/, ""); f.data = data; all.set(path, f); return f; };
  for (const [p, d] of Object.entries(files)) add(p, d);
  const app: any = {
    plugins: { plugins }, internalPlugins: { getPluginById: () => null }, front, text: (p: string) => all.get(p)?.data,
    vault: {
      getAbstractFileByPath: (p: string) => all.get(p) ?? (folders.has(p) ? new TFolder(p) : null), getMarkdownFiles: () => [...all.values()], getRoot: () => new TFolder("/"),
      read: async (f: any) => f.data, create: async (p: string, d: string) => add(p, d), createFolder: async (p: string) => void folders.add(p),
      process: async (f: any, fn: any) => (f.data = fn(f.data)), on: () => ({}),
    },
    fileManager: { generateMarkdownLink: (f: any) => `[[${f.basename}]]`, processFrontMatter: async (f: any, fn: any) => { const fm = front.get(f.path) ?? {}; fn(fm); front.set(f.path, fm); } },
    metadataCache: { getFileCache: (f: any) => ({ frontmatter: /tags: \[task\]/.test(f.data) ? { tags: ["task"] } : {} }) },
    workspace: { on: () => ({}), onLayoutReady: () => {}, iterateRootLeaves: () => {}, getLeaf: () => ({ openFile: async () => {} }), getMostRecentLeaf: () => null, rootSplit: null },
  };
  return app;
}
