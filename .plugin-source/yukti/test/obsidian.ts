// A tiny stand-in for Obsidian: a vault in memory that reads properties, headings and checkboxes from the text itself.
// @ts-expect-error no types installed for it here.
import momentLib from "../node_modules/moment/moment.js";
export const moment = momentLib;
export class Notice { constructor(public m: string) {} }
export class TFile { path = ""; basename = ""; extension = "md"; stat = { mtime: 0 }; data = ""; get name(): string { return `${this.basename}.md`; } }
export class TFolder { constructor(public path: string, public children: any[]) {} get name(): string { return this.path.split("/").pop() ?? ""; } }
export const normalizePath = (p: string): string => p.replace(/\/+/g, "/").replace(/^\/|\/$/g, "");
export const debounce = (f: () => void): (() => void) => f;
export const parseFrontMatterTags = (fm: any): string[] | null => (Array.isArray(fm?.tags) ? fm.tags : null);
export class Modal {}
export class PluginSettingTab {}
export class Setting {}
export class Component {}
export const Keymap = { isModifier: (): boolean => false };
export const Platform = { isPhone: false, isMobile: false, isDesktop: true };
export const setIcon = (): void => {};

const FM = /^---\n([\s\S]*?)\n---\n?/;
const value = (v: string): any => (v === "" ? null : /^\d+$/.test(v) ? Number(v) : v === "true" || v === "false" ? v === "true" : /^\[.*\]$/.test(v) ? v.slice(1, -1).split(",").map((x) => x.trim()) : v.replace(/^"(.*)"$/, "$1"));
export function front(text: string): Record<string, any> | undefined {
  const m = FM.exec(text);
  return m ? Object.fromEntries((m[1] ?? "").split("\n").filter((l) => /^[\w-]+:/.test(l)).map((l) => [l.slice(0, l.indexOf(":")), value(l.slice(l.indexOf(":") + 1).trim())])) : undefined;
}

export function makeApp(files: Record<string, string>, plugins: Record<string, unknown> = {}): any {
  const all = new Map<string, TFile>();
  const add = (path: string, data: string): TFile => { const f = new TFile(); f.path = path; f.basename = path.split("/").pop()!.replace(/\.md$/, ""); f.data = data.replace(/\r\n/g, "\n"); all.set(path, f); return f; };
  for (const [p, d] of Object.entries(files)) add(p, d);
  const made = new Set<string>();
  const folder = (path: string): TFolder | null => {
    const inside = [...all.keys(), ...made].filter((p) => p.startsWith(`${path}/`));
    if (inside.length === 0 && !made.has(path)) return null;
    const names = [...new Set(inside.map((p) => p.slice(path.length + 1).split("/")[0] ?? ""))];
    return new TFolder(path, names.map((n) => all.get(`${path}/${n}`) ?? folder(`${path}/${n}`)));
  };
  return {
    plugins: { plugins }, text: (p: string) => all.get(p)?.data, paths: () => [...all.keys()],
    vault: {
      getMarkdownFiles: () => [...all.values()], getAbstractFileByPath: (p: string) => all.get(p) ?? folder(p), read: async (f: TFile) => f.data, cachedRead: async (f: TFile) => f.data,
      create: async (p: string, d: string) => add(p, d), createFolder: async (p: string) => void made.add(p), process: async (f: TFile, fn: (t: string) => string) => (f.data = fn(f.data)),
    },
    fileManager: {
      generateMarkdownLink: (f: TFile) => `[[${f.basename}]]`,
      processFrontMatter: async (f: TFile, fn: (fm: any) => void) => {
        const fm = front(f.data) ?? {};
        fn(fm);
        f.data = `---\n${Object.entries(fm).map(([k, v]) => `${k}:${v === null || v === undefined ? "" : ` ${Array.isArray(v) ? `[${v.join(", ")}]` : v}`}`).join("\n")}\n---\n${f.data.replace(FM, "")}`;
      },
    },
    metadataCache: {
      getFirstLinkpathDest: (t: string) => [...all.values()].find((f) => f.basename === t || f.path === `${t}.md`) ?? null,
      getFileCache: (f: TFile) => {
        const lines = f.data.split("\n");
        const pos = (line: number): any => ({ start: { line } });
        const items = lines.map((l, i) => ({ l, i, m: /^(\s*)[-*] (?:\[(.)\] ?)?/.exec(l) })).filter((x) => x.m);
        const parent = (n: number): number => { const me = items[n]!; for (let k = n - 1; k >= 0; k--) if ((items[k]!.m![1] ?? "").length < (me.m![1] ?? "").length) return items[k]!.i; return -me.i - 1; };
        return { frontmatter: front(f.data), headings: lines.flatMap((l, i) => { const m = /^(#{1,6})\s+(.*)$/.exec(l); return m ? [{ heading: m[2], level: m[1]!.length, position: pos(i) }] : []; }), listItems: items.map((x, n) => ({ task: x.m![2], parent: parent(n), position: pos(x.i) })) };
      },
    },
  };
}
