// Ugg PR dashboard logic: githoot's three judged bars (its local API, docs/local-api.md in the
// githoot repo) in, one row per PR out. Plain JS, so node tests it: prs-core.test.js.
//
// githoot's one rule: a list it doesn't know is null, never []. A bar (or a portal in it) that
// isn't known goes into `unknown`, so the view says "githoot doesn't know", never "nothing here".

export const AXES = [
  { id: "requested-reviews", label: "review requested" },
  { id: "work-required", label: "work required" },
  { id: "approved", label: "approved" },
];
export const FILTERS = [
  ...AXES,
  { id: "red", label: "checks red" },
  { id: "conflict", label: "conflict" },
  { id: "draft", label: "draft" },
  { id: "muted", label: "muted" },
];
export const DEFAULT_FILTER = AXES.map((a) => a.id);
const ORDER = Object.fromEntries(AXES.map((a, i) => [a.id, i]));

// { axis: answer | null } -> { rows, unknown: [axis] }
export function merge(answers) {
  const byKey = new Map();
  const unknown = [];
  for (const { id } of AXES) {
    const a = answers?.[id];
    const portals = a?.known === true && Array.isArray(a.portals) ? a.portals : null;
    if (!portals || portals.some((p) => p?.known !== true || !Array.isArray(p.entries))) unknown.push(id);
    for (const p of portals ?? []) {
      for (const e of p?.known === true && Array.isArray(p.entries) ? p.entries : []) {
        const key = `${p.id}/${e.key ?? e.url}`;
        let row = byKey.get(key);
        if (!row) byKey.set(key, (row = { ...e, portal: p.id, axes: new Set() }));
        row.axes.add(id);
      }
    }
  }
  const rank = (r) => Math.min(...[...r.axes].map((x) => ORDER[x]));
  const when = (r) => Date.parse(r.updated_at ?? "") || 0;
  const rows = [...byKey.values()].sort((x, y) => rank(x) - rank(y) || when(y) - when(x));
  return { rows, unknown };
}

// Rows (already in merge's order) -> [{ id, label, rows }] in bar order. A PR in two bars sits
// only under its most urgent one; groups without rows drop out.
export function groupRows(rows) {
  const first = (r) => AXES.find((a) => r.axes.has(a.id))?.id;
  return AXES.map((a) => ({ id: a.id, label: a.label, rows: rows.filter((r) => first(r) === a.id) })).filter((g) => g.rows.length);
}

export function tags(r) {
  const t = new Set(r.axes);
  if (r.checks === "failure" || r.checks === "error") t.add("red");
  if (r.conflicting) t.add("conflict");
  if (r.is_draft) t.add("draft");
  if (r.muted) t.add("muted");
  return t;
}

// Shown when any of its tags is switched on; muted PRs only while "muted" is on.
export const filterRows = (rows, on) => rows.filter((r) => (!r.muted || on.has("muted")) && [...tags(r)].some((x) => on.has(x)));

export function age(iso, now) {
  const ms = Date.parse(iso ?? "");
  if (!Number.isFinite(ms)) return "";
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

// ---- my PRs without a reviewer (gh, not githoot: they're in none of its bars) ----------------

// The GraphQL query gh runs: my open PRs with their review requests and who reviewed.
export const MINE_QUERY = `query { search(query: "is:pr is:open author:@me archived:false", type: ISSUE, first: 100) {
  nodes { ... on PullRequest { number title url isDraft updatedAt repository { nameWithOwner }
    reviewRequests(first: 1) { totalCount } reviews(first: 50) { nodes { author { login __typename } } } } } } }`;

// gh's answer -> rows of PRs nobody was asked to review and no human has reviewed (a bot review,
// such as Copilot's, doesn't count), newest first. null when the answer isn't usable: unknown, not empty.
export function withoutReviewer(answer) {
  const nodes = answer?.data?.search?.nodes;
  if (!Array.isArray(nodes)) return null;
  return nodes
    .filter((p) => p?.number && (p.reviewRequests?.totalCount ?? 0) === 0 &&
      !(p.reviews?.nodes ?? []).some((r) => r?.author && r.author.__typename !== "Bot"))
    .map((p) => ({ key: p.url, number: p.number, title: p.title, url: p.url, repo: p.repository?.nameWithOwner ?? "", is_draft: !!p.isDraft, updated_at: p.updatedAt }))
    .sort((a, b) => (Date.parse(b.updated_at) || 0) - (Date.parse(a.updated_at) || 0));
}
