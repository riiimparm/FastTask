import assert from "node:assert/strict";
import test from "node:test";
import { defaultSettings } from "../types.ts";
import { withGroupingOn } from "./grouping.ts";

test("withGroupingOn: false でも見出しをオンに戻す", () => {
  const off = withGroupingOn({ ...defaultSettings, groupingEnabled: false, language: "en" });
  assert.equal(off.groupingEnabled, true);
  assert.equal(off.language, "en");
  const on = withGroupingOn({ ...defaultSettings, groupingEnabled: true });
  assert.equal(on, withGroupingOn(on));
});
