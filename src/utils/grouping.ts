import type { Settings } from "../types.ts";

/** プロジェクト見出しは常に出す。保存値や外部更新が false でも戻す。 */
export function withGroupingOn(settings: Settings): Settings {
  if (settings.groupingEnabled) return settings;
  return { ...settings, groupingEnabled: true };
}
