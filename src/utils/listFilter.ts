import { isMustTask } from "./project.ts";

/**
 * 画面の MUST / PENDING 絞り込み。
 * MUST は isMustTask（isMinimum、または今日が期限の未完了）。
 * PENDING は isPending。未完了だけに限るのは呼び出し側。
 */
export function matchesListFlags(
  task: { status: string; isMinimum?: boolean; dueDate?: string; isPending?: boolean },
  flags: { mustOnly?: boolean; pendingOnly?: boolean },
): boolean {
  if (flags.mustOnly && !isMustTask(task)) return false;
  if (flags.pendingOnly && !task.isPending) return false;
  return true;
}
