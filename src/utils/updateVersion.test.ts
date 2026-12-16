import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalVersion,
  isNewerVersion,
  updateInfoFromRelease,
} from "./updateVersion.ts";

test("FastTask v1.5.1 は 1.5.0 や 1.3.0 より新しい", () => {
  assert.equal(isNewerVersion("FastTask v1.5.1", "1.5.0"), true);
  assert.equal(isNewerVersion("FastTask v1.5.1", "1.3.0"), true);
  assert.equal(isNewerVersion("FastTask v1.5.1", "1.5.1"), false);
});

test("v 付きと素の版番号を同じように比べる", () => {
  assert.equal(isNewerVersion("v1.5.1", "1.5.0"), true);
  assert.equal(isNewerVersion("1.5.1", "v1.5.0"), true);
  assert.equal(isNewerVersion("1.5.1", "1.5.1"), false);
  assert.equal(isNewerVersion("1.5.0", "1.5.1"), false);
});

test("桁が増えても数値で比べる", () => {
  assert.equal(isNewerVersion("1.10.0", "1.9.0"), true);
  assert.equal(isNewerVersion("1.9.0", "1.10.0"), false);
});

test("版として読めない文字列は更新にしない", () => {
  assert.equal(isNewerVersion("FastTask", "1.5.0"), false);
  assert.equal(isNewerVersion("", "1.5.0"), false);
  assert.equal(canonicalVersion("FastTask v1.5.1"), "1.5.1");
  assert.equal(canonicalVersion("latest"), null);
});

test("公開リリースのタグが新しければ案内する", () => {
  assert.deepEqual(
    updateInfoFromRelease("1.5.0", {
      tag_name: "v1.5.1",
      name: "FastTask v1.5.1",
      html_url: "https://github.com/riiimparm/FastTask/releases/tag/v1.5.1",
    }),
    {
      version: "1.5.1",
      releaseUrl: "https://github.com/riiimparm/FastTask/releases/tag/v1.5.1",
    },
  );
});

test("タグが無くても表示名 FastTask v1.5.1 から更新を判定する", () => {
  assert.deepEqual(
    updateInfoFromRelease("1.3.0", { name: "FastTask v1.5.1" }),
    {
      version: "1.5.1",
      releaseUrl: "https://github.com/riiimparm/FastTask/releases/tag/v1.5.1",
    },
  );
});

test("同じ版の公開リリースは案内しない", () => {
  assert.equal(
    updateInfoFromRelease("1.5.1", {
      tag_name: "v1.5.1",
      name: "FastTask v1.5.1",
    }),
    null,
  );
});
