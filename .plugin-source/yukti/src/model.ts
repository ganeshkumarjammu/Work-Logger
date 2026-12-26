/** Status vocabulary. The checkbox character in the note IS the status. */
/** The words and properties a task note uses. All are always read; this picks which are written. */
export const NOTE_VOCABS = ["default", "workos"] as const;
export type NoteVocab = (typeof NOTE_VOCABS)[number];

export const STATUSES = {
  open: { label: "Open", symbol: " ", noteValue: "open" },
  now: { label: "Do now", symbol: "!", noteValue: "now" },
  doing: { label: "In progress", symbol: "/", noteValue: "in-progress" },
  done: { label: "Done", symbol: "x", noteValue: "done" },
  someday: { label: "Someday", symbol: "?", noteValue: "someday" },
  cancelled: { label: "Cancelled", symbol: "-", noteValue: "cancelled" },
} as const;

/** What Work OS calls the statuses that differ. */
const WORKOS_STATUS: Partial<Record<keyof typeof STATUSES, string>> = { open: "todo", doing: "doing" };
export const noteStatus = (v: NoteVocab, s: keyof typeof STATUSES): string => (v === "workos" ? WORKOS_STATUS[s] : undefined) ?? STATUSES[s].noteValue;
export type StatusKey = keyof typeof STATUSES;
export const STATUS_ORDER: readonly StatusKey[] = ["open", "now", "doing", "done", "someday", "cancelled"];

/** Each status and priority has its own shape, so it reads without words or colour. */
export const STATUS_ICON: Record<StatusKey, string> = { open: "circle", now: "zap", doing: "play", done: "check", someday: "clock", cancelled: "x" };

export const BOARD_COLUMNS = ["open", "now", "doing", "done"] as const satisfies readonly StatusKey[];
export type BoardColumn = (typeof BOARD_COLUMNS)[number];

export const PRIORITIES = {
  high: { label: "High", rank: 3, emoji: "⏫" },
  medium: { label: "Medium", rank: 2, emoji: "🔼" },
  low: { label: "Low", rank: 1, emoji: "🔽" },
  none: { label: "No priority", rank: 0, emoji: "" },
} as const;
export type Priority = keyof typeof PRIORITIES;
export const PRIORITY_ICON: Record<Priority, string> = { high: "chevrons-up", medium: "chevron-up", low: "chevron-down", none: "flag" };
export const PRIORITY_CYCLE: readonly Priority[] = ["none", "high", "medium", "low"];

/** Off-the-board lists. A task in one is `- [?]`, plus `[list:: Name]` unless it's in the built-in Someday. */
export const SOMEDAY = "Someday";
export const IGNORED = "Ignored";

/** List names are written inside `[list:: …]`, so brackets and line breaks can't be part of them. */
export const cleanListName = (s: string): string => s.replace(/[[\]()\r\n:]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);

/** Free text kept inside `[why:: …]`: no brackets or line breaks. */
export const cleanFieldText = (s: string): string => s.replace(/[[\]()\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);

/** A checkbox line that lives under a task (or inside a task note). */
export interface Subtask {
  line: number;
  raw: string;
  text: string;
  status: StatusKey;
  children: Subtask[];
}

interface TaskBase {
  id: string;
  path: string;
  title: string;
  status: StatusKey;
  priority: Priority;
  /** The deadline. Planning never changes it. */
  due: string | null;
  /** The day you plan to work on it. */
  scheduled: string | null;
  estMinutes: number | null;
  /** Set when the time was given in days. estMinutes is then days × your free time per day. */
  estDays: number | null;
  /** Focus time logged so far. Compared with the estimate to learn your real pace. */
  spentMinutes: number | null;
  project: string | null;
  /** Which off-the-board list it's in. null = Someday when status is someday. */
  list: string | null;
  /** Why it matters. Asked when you start, shown when you drift. */
  why: string | null;
  completedOn: string | null;
  subtasks: Subtask[];
  sourceName: string;
  mtime: number;
  /** Day the task was written: date in the file name, else the note's created date, else last edit. */
  bornOn: string;
}

export type Task =
  | (TaskBase & { kind: "inline"; line: number; raw: string })
  | (TaskBase & { kind: "note" });

export interface Project {
  name: string;
  notePath: string | null;
  /** From the project note: the finish date, and whether it's being worked on now. */
  deadline: string | null;
  parked: boolean;
  tasks: Task[];
}

/** A note with `type: goal`: something that must be true by a day. */
export interface Goal {
  title: string;
  path: string;
  deadline: string | null;
}

/** One change to a task. Everything in it is written in a single edit. */
export interface TaskPatch {
  status?: StatusKey;
  scheduled?: string | null;
  /** The real deadline. Only the Dates window changes it. */
  due?: string | null;
  estMinutes?: number | null;
  estDays?: number;
  addSpent?: number;
  list?: string | null;
  why?: string;
}

/** Puts back exactly what a change replaced. */
export type Undo = () => Promise<void>;

export interface Progress {
  done: number;
  doing: number;
  total: number;
}

/** Counts every subtask at every depth; cancelled ones are left out of the total. */
export function countSubtasks(nodes: readonly Subtask[]): Progress {
  const acc: Progress = { done: 0, doing: 0, total: 0 };
  const walk = (list: readonly Subtask[]): void => {
    for (const n of list) {
      if (n.status !== "cancelled") {
        acc.total += 1;
        if (n.status === "done") acc.done += 1;
        if (n.status === "doing" || n.status === "now") acc.doing += 1;
      }
      walk(n.children);
    }
  };
  walk(nodes);
  return acc;
}

/** The task you're working on: every In-progress task, highest priority first, then most recently touched. */
export function currentTasks(tasks: readonly Task[]): Task[] {
  return tasks
    .filter((t) => t.status === "doing")
    .sort((a, b) => PRIORITIES[b.priority].rank - PRIORITIES[a.priority].rank || b.mtime - a.mtime);
}

/** The smallest step marked In progress: a step inside a step wins over the one around it. */
export function activeStep(nodes: readonly Subtask[]): Step | null {
  return openSteps(nodes).filter((s) => s.node.status === "doing").sort((a, b) => b.depth - a.depth)[0] ?? null;
}

/** A step you can work on, named with the steps above it: "Draft intro › Find sources". */
export interface Step {
  name: string;
  depth: number;
  node: Subtask;
}

/** Every step still open, at every depth, in the order they're written. */
export function openSteps(nodes: readonly Subtask[], above = "", depth = 0): Step[] {
  return nodes.flatMap((n) => {
    const name = above ? `${above} › ${n.text}` : n.text;
    const mine: Step[] = n.status === "done" || n.status === "cancelled" ? [] : [{ name, depth, node: n }];
    return [...mine, ...openSteps(n.children, name, depth + 1)];
  });
}

/** What the Add-task dialog hands to the writer. */
export interface NewTask {
  text: string;
  priority: Priority;
  project: string | null;
  deadline: string | null;
  /** The day to do it. */
  scheduled: string | null;
  kind: "note" | "line";
}

/** What the New-project dialog hands to the writer. */
export interface NewProject {
  name: string;
  doneWhen: string;
  firstTodo: string;
}

export function assertNever(x: never): never {
  throw new Error(`Unhandled value: ${JSON.stringify(x)}`);
}
