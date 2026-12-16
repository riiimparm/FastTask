import { getVersion } from "@tauri-apps/api/app";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import {
  canonicalVersion,
  isNewerVersion,
  updateInfoFromRelease,
  type RemoteReleaseLabel,
} from "./updateVersion";

const LATEST_RELEASE_API =
  "https://api.github.com/repos/riiimparm/FastTask/releases/latest";

export interface UpdateInfo {
  version: string;
  releaseUrl: string;
}

let pendingUpdate: Update | null = null;

async function fetchLatestRelease(): Promise<RemoteReleaseLabel> {
  const res = await fetch(LATEST_RELEASE_API, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!res.ok) throw new Error(`release lookup failed: ${res.status}`);
  return (await res.json()) as RemoteReleaseLabel;
}

export async function checkForUpdate(): Promise<UpdateInfo | null> {
  let plugin: Update | null = null;
  try {
    plugin = await check();
  } catch {
    plugin = null;
  }

  // 署名付きパッケージを入れられるときはそれを使う。
  if (plugin && isNewerVersion(plugin.version, plugin.currentVersion)) {
    pendingUpdate = plugin;
    const version = canonicalVersion(plugin.version) ?? plugin.version;
    return {
      version,
      releaseUrl: `https://github.com/riiimparm/FastTask/releases/tag/v${version}`,
    };
  }

  // プラグインが null や例外でも、公開リリースのタグ／表示名が新しければ案内する。
  // 失敗を「最新版」と見せない。
  pendingUpdate = null;
  try {
    const current = plugin?.currentVersion || (await getVersion());
    return updateInfoFromRelease(current, await fetchLatestRelease());
  } catch {
    return null;
  }
}

/**
 * 保留中のアップデートをダウンロード＆インストールし、アプリを再起動する。
 * 進捗は 0..1 の割合で onProgress に通知される。
 * 成功時は relaunch でプロセスが入れ替わるため、この関数は戻らない想定。
 */
export async function installUpdate(
  onProgress?: (ratio: number) => void,
): Promise<void> {
  const update = pendingUpdate ?? (await check());
  if (!update) throw new Error("no update available");
  let downloaded = 0;
  let total = 0;
  await update.downloadAndInstall((event) => {
    switch (event.event) {
      case "Started":
        total = event.data.contentLength ?? 0;
        break;
      case "Progress":
        downloaded += event.data.chunkLength;
        if (total > 0) onProgress?.(Math.min(downloaded / total, 1));
        break;
      case "Finished":
        onProgress?.(1);
        break;
    }
  });
  await relaunch();
}
