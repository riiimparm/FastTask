import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { v4 as uuid } from "uuid";
import {
  AppData,
  Settings,
  Tag,
  Task,
  Theme,
  defaultSettings,
  emptyAppData,
} from "./types";
import { parseProjectFromInput } from "./utils/project";
import { withGroupingOn } from "./utils/grouping";
import { osNotify } from "./utils/notify";
import { getDescendants } from "./utils/taskTree";
import { mergeAutoTags } from "./utils/tags";
import { play, SoundKind } from "./utils/sound";

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  const prefersDark =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const dark = theme === "dark" || (theme === "system" && prefersDark);
  root.classList.toggle("dark", dark);
}

let systemMql: MediaQueryList | null = null;
let systemListener: ((e: MediaQueryListEvent) => void) | null = null;

export function bindSystemTheme(getTheme: () => Theme) {
  if (typeof window === "undefined") return;
  if (systemMql && systemListener) {
    systemMql.removeEventListener("change", systemListener);
  }
  systemMql = window.matchMedia("(prefers-color-scheme: dark)");
  systemListener = () => {
    if (getTheme() === "system") applyTheme("system");
  };
  systemMql.addEventListener("change", systemListener);
}

interface State {
  tasks: Task[];
  tags: Tag[];
  settings: Settings;
  loaded: boolean;
  toast?: string;
  undoStack: Task[][];
  init: () => Promise<void>;
  addTask: (rawInput: string, dueDate?: string) => string;
  toggleTask: (id: string) => void;
  updateTask: (id: string, patch: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  reorderTasks: (idsInNewOrder: string[]) => void;
  reorderProjectSections: (projectsInOrder: (string | null)[]) => void;
  setTaskParent: (taskId: string, parentId: string | undefined, dfsOrderedIds: string[]) => void;
  upsertTag: (tag: Tag) => void;
  deleteTag: (id: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  setToast: (msg?: string) => void;
  clearAllData: () => void;
  pushUndo: () => void;
  undo: () => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave(get: () => State) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const s = get();
    const data: AppData = {
      tasks: s.tasks,
      tags: s.tags,
      settings: s.settings,
      version: "1",
    };
    invoke("save_data", { data }).catch((e) => {
      console.error("save_data failed", e);
    });
  }, 150);
}

function extractUrl(input: string): { text: string; url?: string } {
  const m = input.match(/(?:https?|file):\/\/\S+/);
  if (!m) return { text: input };
  const url = m[0];
  const text = input.replace(url, "").replace(/\s{2,}/g, " ").trim();
  return { text, url };
}

function autoTagsFor(body: string, tags: Tag[]): string[] {
  // URL・日付パターンを除いたテキストでキーワードマッチ
  const stripped = body
    .replace(/(?:https?|file):\/\/\S+/gi, " ")
    .replace(/\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}/g, " ")
    .replace(/(?<!\d)\d{1,2}[\/\-]\d{1,2}(?!\d)/g, " ")
    .replace(/\d{1,2}月\d{1,2}日/g, " ")
    .replace(/[月火水木金土日]曜日?/g, " ")
    .replace(/\b(?:today|tomorrow|yesterday|sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?)\b/gi, " ");
  const lower = stripped.toLowerCase();
  const matched: string[] = [];
  for (const t of tags) {
    for (const kw of t.keywords) {
      if (!kw) continue;
      if (lower.includes(kw.toLowerCase())) {
        matched.push(t.id);
        break;
      }
    }
  }
  return matched;
}

/** 設定が有効なときだけ操作音を鳴らす（無効時は AudioContext を作らない） */
function sfx(get: () => State, kind: SoundKind) {
  if (get().settings.soundEnabled) play(kind);
}

function nextOrder(tasks: Task[]): number {
  if (tasks.length === 0) return 0;
  return Math.max(...tasks.map((t) => t.order)) + 1;
}

export const useStore = create<State>((set, get) => ({
  tasks: [],
  tags: [],
  settings: { ...defaultSettings },
  loaded: false,
  toast: undefined,
  undoStack: [],

  pushUndo() {
    const stack = get().undoStack;
    const snapshot = get().tasks.map((t) => ({ ...t }));
    set({ undoStack: [...stack.slice(-9), snapshot] });
  },

  undo() {
    const stack = get().undoStack;
    if (stack.length === 0) return;
    const prev = stack[stack.length - 1];
    set({ tasks: prev, undoStack: stack.slice(0, -1) });
    sfx(get, "nav");
    scheduleSave(get);
  },

  async init() {
    try {
      const raw = await invoke<AppData | null>("load_data");
      const data: AppData = raw ?? emptyAppData();
      const settings = withGroupingOn({ ...defaultSettings, ...(data.settings || {}) });
      let tasks = data.tasks ?? [];
      const tags = data.tags ?? [];

      if (settings.autoDeleteOldCompleted) {
        const threeMonthsAgo = new Date();
        threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
        tasks = tasks.filter(
          (t) =>
            !(
              t.status === "done" &&
              t.completedAt &&
              new Date(t.completedAt) < threeMonthsAgo
            ),
        );
      }

      set({ tasks, tags, settings, loaded: true });
      applyTheme(settings.theme);
      bindSystemTheme(() => get().settings.theme);
      document.documentElement.lang = settings.language;
      scheduleSave(get);

      // 3日以上放置されたtodoタスクを通知
      const threeDaysAgo = new Date();
      threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
      const staleTasks = tasks.filter(
        (t) => t.status === "todo" && new Date(t.createdAt) < threeDaysAgo,
      );
      if (staleTasks.length > 0) {
        const isJa = settings.language === "ja";
        osNotify(
          "FastTask",
          isJa
            ? `${staleTasks.length}件のタスクが3日以上放置されています`
            : `${staleTasks.length} task${staleTasks.length > 1 ? "s" : ""} pending for 3+ days`,
        );
      }
    } catch (e) {
      console.error("load_data failed", e);
      set({ loaded: true, toast: `Failed to load: ${e}` });
    }
  },

  addTask(rawInput, dueDate) {
    const trimmed = rawInput.trim();
    if (!trimmed) return "";
    get().pushUndo();
    const urlEnabled = get().settings.urlEnabled ?? true;
    const { text: withoutUrl, url: autoUrl } = urlEnabled ? extractUrl(trimmed) : { text: trimmed, url: undefined };
    const { projectName, body } = parseProjectFromInput(withoutUrl);
    const title = projectName ? `:${projectName} ${body}` : body;
    const titleForTagMatch = body || title;
    const now = new Date().toISOString();
    const todoTasks = get().tasks.filter((t) => t.status === "todo");
    const task: Task = {
      id: uuid(),
      title,
      projectName,
      status: "todo",
      tags: autoTagsFor(titleForTagMatch, get().tags),
      url: autoUrl,
      dueDate,
      createdAt: now,
      order: nextOrder(todoTasks),
    };
    set({ tasks: [...get().tasks, task] });
    sfx(get, "create");
    scheduleSave(get);
    return task.id;
  },

  toggleTask(id) {
    get().pushUndo();
    const now = new Date().toISOString();
    const task = get().tasks.find((t) => t.id === id);
    if (!task) return;
    if (task.status === "todo") {
      // 完了時：全子孫も完了にカスケード
      const descendantIds = new Set(getDescendants(id, get().tasks).map((t) => t.id));
      set({
        tasks: get().tasks.map((t) =>
          t.id === id || descendantIds.has(t.id)
            ? { ...t, status: "done", completedAt: now }
            : t,
        ),
      });
      sfx(get, "complete");
    } else {
      set({
        tasks: get().tasks.map((t) =>
          t.id === id ? { ...t, status: "todo", completedAt: undefined } : t,
        ),
      });
      sfx(get, "nav");
    }
    scheduleSave(get);
  },

  updateTask(id, patch) {
    const tasks = get().tasks;
    const updated = tasks.map((t) => {
      if (t.id !== id) return t;
      const next = { ...t, ...patch };
      if (patch.title !== undefined) {
        const urlEnabled = get().settings.urlEnabled ?? true;
        const { text: withoutUrl, url: autoUrl } = urlEnabled
          ? extractUrl(patch.title.trim())
          : { text: patch.title.trim(), url: undefined };
        const { projectName, body } = parseProjectFromInput(withoutUrl);
        next.title = projectName ? `:${projectName} ${body}` : body;
        next.projectName = projectName;
        if (autoUrl) next.url = autoUrl;
        // 丸ごと再計算すると既存のタグ順が壊れ手動タグも消えるのでマージする
        next.tags = mergeAutoTags(t.tags ?? [], autoTagsFor(body || next.title, get().tags));
      }
      return next;
    });

    // isPending / isMinimum の変更を子孫に伝播
    if (patch.isPending !== undefined || patch.isMinimum !== undefined) {
      const descendantIds = new Set(getDescendants(id, tasks).map((t) => t.id));
      const propagated = updated.map((t) => {
        if (!descendantIds.has(t.id)) return t;
        const p: Partial<Task> = {};
        if (patch.isPending !== undefined) p.isPending = patch.isPending;
        if (patch.isMinimum !== undefined) p.isMinimum = patch.isMinimum;
        return { ...t, ...p };
      });
      set({ tasks: propagated });
    } else {
      set({ tasks: updated });
    }
    scheduleSave(get);
  },

  deleteTask(id) {
    get().pushUndo();
    const descendantIds = new Set(getDescendants(id, get().tasks).map((t) => t.id));
    set({ tasks: get().tasks.filter((t) => t.id !== id && !descendantIds.has(t.id)) });
    sfx(get, "delete");
    scheduleSave(get);
  },

  reorderTasks(idsInNewOrder) {
    get().pushUndo();
    const byId = new Map(get().tasks.map((t) => [t.id, t]));
    const others = get().tasks.filter((t) => !idsInNewOrder.includes(t.id));
    const reordered = idsInNewOrder
      .map((id, idx) => {
        const t = byId.get(id);
        if (!t) return null;
        return { ...t, order: idx };
      })
      .filter((x): x is Task => !!x);

    // D&D後の整合チェック：child.order < parent.order なら独立化
    const allTasks = [...others, ...reordered];
    const orderById = new Map(allTasks.map((t) => [t.id, t.order]));
    const consistent = allTasks.map((t) => {
      if (!t.parentId) return t;
      const parentOrder = orderById.get(t.parentId);
      if (parentOrder === undefined || t.order <= parentOrder) {
        return { ...t, parentId: undefined };
      }
      return t;
    });

    set({ tasks: consistent });
    scheduleSave(get);
  },

  setTaskParent(taskId, parentId, dfsOrderedIds) {
    get().pushUndo();
    const tasks = get().tasks;
    // parentId 更新
    const withNewParent = tasks.map((t) =>
      t.id === taskId ? { ...t, parentId } : t,
    );
    // DFS順で order を再割り当て
    const byId = new Map(withNewParent.map((t) => [t.id, t]));
    const others = withNewParent.filter((t) => !dfsOrderedIds.includes(t.id));
    const reordered = dfsOrderedIds
      .map((id, idx) => {
        const t = byId.get(id);
        if (!t) return null;
        return { ...t, order: idx };
      })
      .filter((x): x is Task => !!x);
    set({ tasks: [...others, ...reordered] });
    scheduleSave(get);
  },

  reorderProjectSections(projectsInOrder) {
    const todoTasks = get().tasks.filter((t) => t.status === "todo");
    const others = get().tasks.filter((t) => t.status !== "todo");
    const sections = new Map<string, Task[]>();
    for (const t of todoTasks) {
      const key = t.projectName ?? "__none__";
      if (!sections.has(key)) sections.set(key, []);
      sections.get(key)!.push(t);
    }
    let order = 0;
    const flat: Task[] = [];
    for (const p of projectsInOrder) {
      const key = p ?? "__none__";
      const arr = sections.get(key);
      if (!arr) continue;
      for (const t of arr.sort((a, b) => a.order - b.order)) {
        flat.push({ ...t, order: order++ });
      }
      sections.delete(key);
    }
    for (const [, arr] of sections) {
      for (const t of arr.sort((a, b) => a.order - b.order)) {
        flat.push({ ...t, order: order++ });
      }
    }
    set({ tasks: [...others, ...flat] });
    scheduleSave(get);
  },

  upsertTag(tag) {
    const exists = get().tags.some((t) => t.id === tag.id);
    const nextTags = exists
      ? get().tags.map((t) => (t.id === tag.id ? tag : t))
      : [...get().tags, tag];

    const updatedTasks = get().tasks.map((task) => {
      const titleForMatch =
        task.projectName && task.title.startsWith(`:${task.projectName} `)
          ? task.title.slice(task.projectName.length + 2)
          : task.title;
      const lower = titleForMatch.toLowerCase();
      const matches = tag.keywords.some((kw) => kw && lower.includes(kw.toLowerCase()));
      if (matches && !task.tags.includes(tag.id)) {
        return { ...task, tags: [...task.tags, tag.id] };
      }
      return task;
    });

    set({ tags: nextTags, tasks: updatedTasks });
    scheduleSave(get);
  },

  deleteTag(id) {
    set({
      tags: get().tags.filter((t) => t.id !== id),
      tasks: get().tasks.map((t) => ({
        ...t,
        tags: t.tags.filter((x) => x !== id),
      })),
    });
    scheduleSave(get);
  },

  updateSettings(patch) {
    const next = withGroupingOn({ ...get().settings, ...patch });
    set({ settings: next });
    if (patch.theme !== undefined) applyTheme(next.theme);
    if (patch.language !== undefined) document.documentElement.lang = next.language;
    if (patch.soundEnabled) play("complete"); // ONにした瞬間に試聴
    scheduleSave(get);
  },

  setToast(msg) {
    set({ toast: msg });
  },
  clearAllData() {
    set({ tasks: [], tags: [], undoStack: [] });
    scheduleSave(get);
  },
}));
