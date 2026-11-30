import assert from "node:assert/strict";
import test from "node:test";
import { matchesListFlags } from "./listFilter.ts";
import { todayIso } from "./project.ts";

const today = todayIso();

test("絞り込みがオフならどのタスクも残す", () => {
  const plain = { status: "todo" };
  assert.equal(matchesListFlags(plain, {}), true);
  assert.equal(matchesListFlags(plain, { mustOnly: false, pendingOnly: false }), true);
});

test("MUST絞り込みは isMinimum と今日が期限の未完了だけ", () => {
  assert.equal(matchesListFlags({ status: "todo", isMinimum: true }, { mustOnly: true }), true);
  assert.equal(matchesListFlags({ status: "todo", dueDate: today }, { mustOnly: true }), true);
  assert.equal(matchesListFlags({ status: "todo" }, { mustOnly: true }), false);
  assert.equal(matchesListFlags({ status: "todo", isPending: true }, { mustOnly: true }), false);
  assert.equal(matchesListFlags({ status: "todo", dueDate: "2000-01-01" }, { mustOnly: true }), false);
  // 完了済みの isMinimum は MUST。期限が今日でも完了なら、フラグが無い限り MUST ではない
  assert.equal(matchesListFlags({ status: "done", isMinimum: true }, { mustOnly: true }), true);
  assert.equal(matchesListFlags({ status: "done", dueDate: today }, { mustOnly: true }), false);
});

test("PENDING絞り込みは isPending だけ", () => {
  assert.equal(matchesListFlags({ status: "todo", isPending: true }, { pendingOnly: true }), true);
  assert.equal(matchesListFlags({ status: "todo", isPending: false }, { pendingOnly: true }), false);
  assert.equal(matchesListFlags({ status: "todo" }, { pendingOnly: true }), false);
  assert.equal(matchesListFlags({ status: "done", isPending: true }, { pendingOnly: true }), true);
});

test("MUST と PENDING を同時にオンにすると両方を満たすものだけ", () => {
  const both = { mustOnly: true, pendingOnly: true };
  assert.equal(matchesListFlags({ status: "todo", isMinimum: true, isPending: true }, both), true);
  assert.equal(matchesListFlags({ status: "todo", dueDate: today, isPending: true }, both), true);
  assert.equal(matchesListFlags({ status: "todo", isMinimum: true }, both), false);
  assert.equal(matchesListFlags({ status: "todo", isPending: true }, both), false);
});
