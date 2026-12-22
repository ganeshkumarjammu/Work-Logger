/** Status vocabulary. The checkbox character in the note IS the status. */
export const STATUSES = {
  open: { label: "Open", symbol: " " },
  now: { label: "Do now", symbol: "!" },
  doing: { label: "In progress", symbol: "/" },
  done: { label: "Done", symbol: "x" },
  cancelled: { label: "Cancelled", symbol: "-" },
} as const;
export type StatusKey = keyof typeof STATUSES;
export const STATUS_ORDER: readonly StatusKey[] = ["open", "now", "doing", "done", "cancelled"];

/** Which words a task note's frontmatter uses. Both are always read; this picks what is written. */
export type NoteVocab = "tasknotes" | "workos";
export const NOTE_WORDS: Record<NoteVocab, { label: string; status: Record<StatusKey, string>; doneKey: string }> = {
  tasknotes: {
    label: "TaskNotes: open / in-progress / done, completedDate",
    status: { open: "open", now: "now", doing: "in-progress", done: "done", cancelled: "cancelled" },
    doneKey: "completedDate",
  },
  workos: {
    label: "Work OS: todo / doing / done, done date",
    status: { open: "todo", now: "now", doing: "doing", done: "done", cancelled: "cancelled" },
    doneKey: "done",
  },
};

export const BOARD_COLUMNS = ["open", "now", "doing", "done"] as const satisfies readonly StatusKey[];
export type BoardColumn = (typeof BOARD_COLUMNS)[number];

export const PRIORITIES = {
  high: { label: "High", rank: 3, emoji: "⏫" },
  medium: { label: "Medium", rank: 2, emoji: "🔼" },
  low: { label: "Low", rank: 1, emoji: "🔽" },
  none: { label: "No priority", rank: 0, emoji: "" },
} as const;
export type Priority = keyof typeof PRIORITIES;
export const PRIORITY_CYCLE: readonly Priority[] = ["none", "high", "medium", "low"];

/** A checkbox line that lives under a task (or inside a task note). */
export interface Subtask {
  line: number;
  raw: string;
  text: string;
  status: StatusKey;
  /** The heading it sits under ("" when none). Task notes group their steps by it. */
  section: string;
  children: Subtask[];
}

interface TaskBase {
  id: string;
  path: string;
  title: string;
  status: StatusKey;
  priority: Priority;
  due: string | null;
  estMinutes: number | null;
  project: string | null;
  completedOn: string | null;
  subtasks: Subtask[];
  sourceName: string;
  mtime: number;
}

export type Task =
  | (TaskBase & { kind: "inline"; line: number; raw: string })
  | (TaskBase & { kind: "note" });

export interface Project {
  name: string;
  notePath: string | null;
  tasks: Task[];
}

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

export function assertNever(x: never): never {
  throw new Error(`Unhandled value: ${JSON.stringify(x)}`);
}
