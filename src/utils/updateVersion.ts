/**
 * 公開リリースのタグや表示名から x.y.z を取り出す。
 * 「v1.5.1」「1.5.1」「FastTask v1.5.1」を同じ版として扱う。
 */
export function extractVersion(raw: string): [number, number, number] | null {
  const match = raw.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function canonicalVersion(raw: string): string | null {
  const version = extractVersion(raw);
  return version ? version.join(".") : null;
}

/** 数値で比較する。1.10.0 は 1.9.0 より新しい。同じ版や解釈できない文字列は偽。 */
export function isNewerVersion(remote: string, current: string): boolean {
  const next = extractVersion(remote);
  const installed = extractVersion(current);
  if (!next || !installed) return false;
  for (let i = 0; i < 3; i++) {
    if (next[i] !== installed[i]) return next[i] > installed[i];
  }
  return false;
}

export interface RemoteReleaseLabel {
  tag_name?: string | null;
  name?: string | null;
  html_url?: string | null;
}

/**
 * インストール中の版より新しい公開リリースなら、案内に使う版と URL を返す。
 * タグを優先し、無ければ表示名を読む。表示名が「FastTask v1.5.1」でも版を拾う。
 */
export function updateInfoFromRelease(
  currentVersion: string,
  release: RemoteReleaseLabel,
): { version: string; releaseUrl: string } | null {
  const remote = [release.tag_name, release.name].find(
    (value): value is string =>
      typeof value === "string" && isNewerVersion(value, currentVersion),
  );
  if (!remote) return null;
  const version = canonicalVersion(remote);
  if (!version) return null;
  return {
    version,
    releaseUrl:
      release.html_url ||
      `https://github.com/riiimparm/FastTask/releases/tag/v${version}`,
  };
}
