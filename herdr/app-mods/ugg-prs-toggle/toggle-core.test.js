// node --test mods/ugg-*-toggle/toggle-core.test.js (the same file sits in ugg-prs-toggle and ugg-argocd-toggle)
import { test } from "node:test";
import assert from "node:assert/strict";
import { toggleAction } from "./toggle-core.js";

const stack = (active, ...kids) => ({ id: "root", children: [{ id: "work-stack", type: "stack", active, children: ["work", ...kids].map((id) => ({ id })) }] });

test("with the view in the work stack: show it, or go back to work when it's showing", () => {
  assert.deepEqual(toggleAction(stack("work", "prs"), "prs", null), { do: "select", child: "prs" });
  assert.deepEqual(toggleAction(stack("prs", "prs"), "prs", null), { do: "select", child: "work" });
});

test("without it in the layout: open it as a window, or close the window that's open", () => {
  assert.deepEqual(toggleAction({ id: "root", children: [] }, "prs", null), { do: "open-window" });
  assert.deepEqual(toggleAction({ id: "root", children: [] }, "prs", "ov7"), { do: "close-window", id: "ov7" });
  // a work stack without this view counts as none
  assert.deepEqual(toggleAction(stack("work", "timeline"), "prs", null), { do: "open-window" });
});
