import { isMustTask, todayIso } from "./project.ts";

/** only ダイヤルの順。none は絞り込みなし。 */
export const LIST_FILTERS = ["none", "must", "pending", "expired"] as const;
export type ListFilter = (typeof LIST_FILTERS)[number];

export function nextListFilter(current: ListFilter): ListFilter {
  const index = LIST_FILTERS.indexOf(current);
  return LIST_FILTERS[(index + 1) % LIST_FILTERS.length];
}

/**
 * 画面の only 絞り込み。未完了一覧への限定は呼び出し側。
 * must は isMustTask（isMinimum、または今日が期限の未完了）。
 * pending は isPending。
 * expired は期限が今日より前の未完了（画面の期限切れと同じ。今日ちょうどは含めない）。
 */
export function matchesListFilter(
  task: { status: string; isMinimum?: boolean; dueDate?: string; isPending?: boolean },
  filter: ListFilter,
  today = todayIso(),
): boolean {
  switch (filter) {
    case "none":
      return true;
    case "must":
      return isMustTask(task);
    case "pending":
      return !!task.isPending;
    case "expired":
      return task.status === "todo" && !!task.dueDate && task.dueDate < today;
  }
}
