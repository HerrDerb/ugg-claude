// node --test mods/ugg/groups-core.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize, arrange, assign, toggleFold, prune, owner } from "./groups-core.js";

const row = (id, tree = null) => ({ w: { id }, tree });

test("normalize turns junk into an empty state", () => {
  assert.deepEqual(normalize(undefined), { order: [], of: {}, folded: [] });
  assert.deepEqual(normalize({ order: "x", of: null }), { order: [], of: {}, folded: [] });
});

test("a space without a group stays in the loose list", () => {
  const r = arrange([row("a"), row("b")], normalize({}));
  assert.deepEqual(r.loose.map((x) => x.w.id), ["a", "b"]);
  assert.deepEqual(r.groups, []);
});

test("grouped spaces go under their group, in group order, keeping list order", () => {
  const s = { order: ["Work", "Fun"], of: { c: "Fun", a: "Work", d: "Work" }, folded: ["Fun"] };
  const r = arrange([row("a"), row("b"), row("c"), row("d")], s);
  assert.deepEqual(r.loose.map((x) => x.w.id), ["b"]);
  assert.deepEqual(r.groups.map((g) => [g.name, g.folded, g.rows.map((x) => x.w.id)]), [
    ["Work", false, ["a", "d"]],
    ["Fun", true, ["c"]],
  ]);
});

test("a group with no shown spaces is not drawn", () => {
  const s = { order: ["Work", "Away"], of: { a: "Work", gone: "Away" }, folded: [] };
  assert.deepEqual(arrange([row("a")], s).groups.map((g) => g.name), ["Work"]);
});

test("worktree rows follow their main checkout, whatever they were given", () => {
  const s = { order: ["Work"], of: { a: "Work", wt: "Other" }, folded: [] };
  const r = arrange([row("a"), row("wt", "└─"), row("b")], s);
  assert.deepEqual(r.groups[0].rows.map((x) => x.w.id), ["a", "wt"]);
  assert.deepEqual(r.loose.map((x) => x.w.id), ["b"]);
});

test("owner of a worktree row is its main checkout", () => {
  const rows = [row("a"), row("wt1", "├─"), row("wt2", "└─"), row("b")];
  assert.equal(owner(rows, "wt2"), "a");
  assert.equal(owner(rows, "b"), "b");
  assert.equal(owner(rows, "missing"), "missing");
});

test("assign to a new name adds the group at the end", () => {
  const s = assign({ order: ["Work"], of: { a: "Work" }, folded: [] }, "b", "  Fun ");
  assert.deepEqual(s, { order: ["Work", "Fun"], of: { a: "Work", b: "Fun" }, folded: [] });
});

test("moving the last space out makes the group disappear, fold state too", () => {
  const s = assign({ order: ["Work", "Fun"], of: { a: "Work", b: "Fun" }, folded: ["Fun"] }, "b", null);
  assert.deepEqual(s, { order: ["Work"], of: { a: "Work" }, folded: [] });
});

test("an empty name means no group", () => {
  assert.deepEqual(assign({ order: ["Work"], of: { a: "Work" }, folded: [] }, "a", "   "), { order: [], of: {}, folded: [] });
});

test("assign does not change the state it was given", () => {
  const s = { order: ["Work"], of: { a: "Work" }, folded: [] };
  assign(s, "b", "Fun");
  assert.deepEqual(s, { order: ["Work"], of: { a: "Work" }, folded: [] });
});

test("toggleFold flips one group", () => {
  const s = { order: ["Work"], of: { a: "Work" }, folded: [] };
  assert.deepEqual(toggleFold(s, "Work").folded, ["Work"]);
  assert.deepEqual(toggleFold(toggleFold(s, "Work"), "Work").folded, []);
});

test("prune forgets closed spaces and drops groups left empty", () => {
  const s = { order: ["Work", "Fun"], of: { a: "Work", gone: "Fun" }, folded: ["Fun"] };
  assert.deepEqual(prune(s, new Set(["a"])), { order: ["Work"], of: { a: "Work" }, folded: [] });
});

test("prune returns the same object when nothing changed (no needless write)", () => {
  const s = { order: ["Work"], of: { a: "Work" }, folded: [] };
  assert.equal(prune(s, new Set(["a", "b"])), s);
});
