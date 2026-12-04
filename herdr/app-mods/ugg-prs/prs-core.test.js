// node --test mods/ugg-prs/prs-core.test.js
// Made-up answers shaped like githoot's local API (docs/local-api.md): /<token>/<axis>/entries.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AXES, merge, filterRows, groupRows, withoutReviewer, DEFAULT_FILTER, FILTERS, age } from "./prs-core.js";

const NOW = Date.parse("2026-12-04T16:00:00Z");
const pr = (number, o = {}) => ({
  key: `PR_${number}`, id: `PR_${number}`, url: `https://github.com/acme/widget/pull/${number}`,
  title: `PR ${number}`, repo: "acme/widget", number, author: "alice", updated_at: "2026-12-04T15:00:00Z",
  is_draft: false, conflicting: false, bot_review: null, checks: "success", verdicts: [], pending_reviewers: [],
  branch: `b-${number}`, head_ref: `refs/pull/${number}/head`, labels: [], changes: null, muted: false, muted_until_unix: null, ...o,
});
const bar = (axis, entries, known = true) => ({
  schema: 1, axis, version: 1, generated_at_unix: NOW / 1000, polled_age_seconds: 10, known,
  portals: [{ id: "github", display_name: "GitHub", inbox_url: "https://github.com/pulls/inbox", known, entries: known ? entries : null }],
});

test("the three bars githoot has", () => {
  assert.deepEqual(AXES.map((a) => a.id), ["requested-reviews", "work-required", "approved"]);
});

test("bars merge into one row per PR, with every bar it is in", () => {
  const { rows, unknown } = merge({
    "requested-reviews": bar("requested-reviews", [pr(1)]),
    "work-required": bar("work-required", [pr(2, { checks: "failure" })]),
    approved: bar("approved", [pr(2, { checks: "failure" }), pr(3)]),
  });
  assert.deepEqual(unknown, []);
  assert.deepEqual(rows.map((r) => [r.number, [...r.axes].sort()]), [[1, ["requested-reviews"]], [2, ["approved", "work-required"]], [3, ["approved"]]]);
});

test("a bar githoot doesn't know is reported unknown, never read as empty", () => {
  const { rows, unknown } = merge({
    "requested-reviews": bar("requested-reviews", null, false),
    "work-required": bar("work-required", [pr(2)]),
    approved: null, // not reachable
  });
  assert.deepEqual(unknown.sort(), ["approved", "requested-reviews"]);
  assert.deepEqual(rows.map((r) => r.number), [2]);
});

test("a portal not known inside a known bar counts as unknown too", () => {
  const b = bar("approved", [pr(3)]);
  b.portals.push({ id: "gitlab", display_name: "GitLab", known: false, entries: null });
  assert.deepEqual(merge({ "requested-reviews": bar("requested-reviews", []), "work-required": bar("work-required", []), approved: b }).unknown, ["approved"]);
});

test("order: needs-you first (review requested, then work required), then approved; newest first inside", () => {
  const { rows } = merge({
    "requested-reviews": bar("requested-reviews", [pr(1, { updated_at: "2026-12-04T10:00:00Z" }), pr(4, { updated_at: "2026-12-04T15:30:00Z" })]),
    "work-required": bar("work-required", [pr(2)]),
    approved: bar("approved", [pr(3, { updated_at: "2026-12-04T15:59:00Z" })]),
  });
  assert.deepEqual(rows.map((r) => r.number), [4, 1, 2, 3]);
});

test("filters: bars plus red checks, conflict and draft; muted PRs only with 'muted' on", () => {
  assert.deepEqual(FILTERS.map((f) => f.id), ["requested-reviews", "work-required", "approved", "red", "conflict", "draft", "muted"]);
  assert.deepEqual([...DEFAULT_FILTER].sort(), ["approved", "requested-reviews", "work-required"]);
  const { rows } = merge({
    "requested-reviews": bar("requested-reviews", [pr(1, { checks: "failure" }), pr(5, { muted: true })]),
    "work-required": bar("work-required", [pr(2, { conflicting: true, is_draft: true })]),
    approved: bar("approved", [pr(3, { checks: "error" })]),
  });
  assert.deepEqual(filterRows(rows, new Set(DEFAULT_FILTER)).map((r) => r.number).sort(), [1, 2, 3]);
  assert.deepEqual(filterRows(rows, new Set(["red"])).map((r) => r.number).sort(), [1, 3]);
  assert.deepEqual(filterRows(rows, new Set(["conflict"])).map((r) => r.number), [2]);
  assert.deepEqual(filterRows(rows, new Set(["draft"])).map((r) => r.number), [2]);
  assert.deepEqual(filterRows(rows, new Set([...DEFAULT_FILTER, "muted"])).map((r) => r.number).sort(), [1, 2, 3, 5]);
});

test("age reads like a person would say it", () => {
  assert.equal(age("2026-12-04T15:59:30Z", NOW), "30s");
  assert.equal(age("2026-12-04T13:00:00Z", NOW), "3h");
  assert.equal(age("2026-11-20T16:00:00Z", NOW), "14d");
  assert.equal(age(null, NOW), "");
});

test("grouped by bar, in bar order; a PR in two bars sits only under its most urgent one; empty groups drop out", () => {
  const { rows } = merge({
    "requested-reviews": bar("requested-reviews", [pr(1)]),
    "work-required": bar("work-required", []),
    approved: bar("approved", [pr(1), pr(3), pr(4, { updated_at: "2026-12-04T15:59:00Z" })]),
  });
  assert.deepEqual(groupRows(rows).map((g) => [g.id, g.label, g.rows.map((r) => r.number)]), [
    ["requested-reviews", "review requested", [1]],
    ["approved", "approved", [4, 3]],
  ]);
  assert.deepEqual(groupRows([]), []);
});

// gh api graphql: search(query: "is:pr is:open author:@me archived:false", type: ISSUE) for "my PRs without a reviewer".
const mine = (number, { requested = 0, reviewers = [], draft = false, repo = "acme/backend", updated = "2026-12-04T15:00:00Z" } = {}) => ({
  number, title: `mine ${number}`, url: `https://github.com/${repo}/pull/${number}`, isDraft: draft, updatedAt: updated,
  repository: { nameWithOwner: repo },
  reviewRequests: { totalCount: requested },
  reviews: { nodes: reviewers.map(([login, type]) => ({ author: { login, __typename: type } })) },
});
const search = (...nodes) => ({ data: { search: { issueCount: nodes.length, nodes } } });

test("no reviewer: nothing requested and no human review; bot reviews (Copilot) don't count; newest first", () => {
  const rows = withoutReviewer(search(
    mine(1),
    mine(2, { requested: 1 }),
    mine(3, { reviewers: [["copilot-pull-request-reviewer", "Bot"]], updated: "2026-12-04T15:30:00Z" }),
    mine(4, { reviewers: [["bob", "User"], ["copilot-pull-request-reviewer", "Bot"]] }),
    mine(5, { draft: true, repo: "HerrDerb/githoot", updated: "2026-12-01T10:00:00Z" }),
  ));
  assert.deepEqual(rows.map((r) => r.number), [3, 1, 5]);
  assert.deepEqual(rows.map((r) => r.repo), ["acme/backend", "acme/backend", "HerrDerb/githoot"]);
  assert.equal(rows[2].is_draft, true);
  assert.equal(rows[0].url, "https://github.com/acme/backend/pull/3");
});

test("a failed or odd gh answer gives null (unknown), not an empty list", () => {
  assert.equal(withoutReviewer({ errors: [{ message: "bad credentials" }] }), null);
  assert.equal(withoutReviewer(null), null);
  assert.deepEqual(withoutReviewer(search()), []);
});
