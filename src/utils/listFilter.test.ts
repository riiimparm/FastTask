import assert from "node:assert/strict";
import test from "node:test";
import { LIST_FILTERS, matchesListFilter, nextListFilter, type ListFilter } from "./listFilter.ts";
import { todayIso } from "./project.ts";

const today = todayIso();

test("only ダイヤルは none → must → pending → expired → none", () => {
  let current: ListFilter = "none";
  const seen: ListFilter[] = [];
  for (let i = 0; i < LIST_FILTERS.length; i++) {
    current = nextListFilter(current);
    seen.push(current);
  }
  assert.deepEqual(seen, ["must", "pending", "expired", "none"]);
  assert.equal(nextListFilter("expired"), "none");
});

test("none はどのタスクも残す", () => {
  assert.equal(matchesListFilter({ status: "todo" }, "none", today), true);
  assert.equal(matchesListFilter({ status: "todo", dueDate: "2000-01-01" }, "none", today), true);
});

test("must は isMinimum と今日が期限の未完了だけ", () => {
  assert.equal(matchesListFilter({ status: "todo", isMinimum: true }, "must", today), true);
  assert.equal(matchesListFilter({ status: "todo", dueDate: today }, "must", today), true);
  assert.equal(matchesListFilter({ status: "todo" }, "must", today), false);
  assert.equal(matchesListFilter({ status: "todo", isPending: true }, "must", today), false);
  assert.equal(matchesListFilter({ status: "todo", dueDate: "2000-01-01" }, "must", today), false);
  assert.equal(matchesListFilter({ status: "done", isMinimum: true }, "must", today), true);
  assert.equal(matchesListFilter({ status: "done", dueDate: today }, "must", today), false);
});

test("pending は isPending だけ", () => {
  assert.equal(matchesListFilter({ status: "todo", isPending: true }, "pending", today), true);
  assert.equal(matchesListFilter({ status: "todo", isPending: false }, "pending", today), false);
  assert.equal(matchesListFilter({ status: "todo" }, "pending", today), false);
  assert.equal(matchesListFilter({ status: "done", isPending: true }, "pending", today), true);
});

test("expired は期限が今日より前の未完了だけ", () => {
  assert.equal(matchesListFilter({ status: "todo", dueDate: "2000-01-01" }, "expired", today), true);
  assert.equal(matchesListFilter({ status: "todo", dueDate: today }, "expired", today), false);
  assert.equal(matchesListFilter({ status: "todo", dueDate: "2999-01-01" }, "expired", today), false);
  assert.equal(matchesListFilter({ status: "todo" }, "expired", today), false);
  assert.equal(matchesListFilter({ status: "todo", isMinimum: true }, "expired", today), false);
  assert.equal(matchesListFilter({ status: "done", dueDate: "2000-01-01" }, "expired", today), false);
});
