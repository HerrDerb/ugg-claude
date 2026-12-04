// Ugg Argo CD dashboard logic: Prometheus' answer for `argocd_app_info` (from the Prometheus that
// scrapes Argo CD) in, sorted and filtered rows out. Plain JS, so node tests it: argocd-core.test.js.
//
// The metric carries per app: name, project, sync_status, health_status, phase (the last or running
// operation), dest_server, dest_namespace. No messages, revision or per-resource progress.
// An app can be in several groups at once (a running sync is often progressing and out of sync too);
// the filter shows a row when any of its groups is switched on.

export const GROUPS = [
  { id: "error", label: "errors" },
  { id: "syncing", label: "syncing" },
  { id: "progressing", label: "progressing" },
  { id: "outofsync", label: "out of sync" },
  { id: "healthy", label: "calm" },
];
export const DEFAULT_FILTER = ["error", "syncing", "progressing"];
const ORDER = Object.fromEntries(GROUPS.map((g, i) => [g.id, i]));

const BAD_HEALTH = new Set(["Degraded", "Missing"]);
const BAD_PHASE = new Set(["Failed", "Error"]);

// The cluster an app deploys to, by name: `names` (the local config's "clusters") maps a part of the
// destination host to a name, e.g. { "kubernetes.default.svc": "ops", "-dev-": "dev" }. Without a
// match, in-cluster is "in-cluster" and anything else shows as its host.
export function clusterOf(server, names = {}) {
  const s = String(server ?? "");
  for (const [part, name] of Object.entries(names ?? {})) if (part && s.includes(part)) return name;
  if (s.includes("kubernetes.default.svc")) return "in-cluster";
  return s.replace(/^https?:[/][/]/, "").replace(/:[0-9]+$/, "");
}

export function toRow(names, sample) {
  const m = sample?.metric ?? {};
  const sync = m.sync_status ?? "Unknown";
  const health = m.health_status ?? "Unknown";
  const phase = m.phase ?? null;

  const groups = new Set();
  if (BAD_HEALTH.has(health) || BAD_PHASE.has(phase)) groups.add("error");
  if (phase === "Running" || phase === "Terminating") groups.add("syncing");
  if (health === "Progressing") groups.add("progressing");
  if (sync === "OutOfSync") groups.add("outofsync");
  if (!groups.size && sync === "Synced" && health === "Healthy") groups.add("healthy");

  const cluster = clusterOf(m.dest_server, names);
  return { key: `${cluster}/${m.name}`, name: m.name ?? "?", cluster, ns: m.dest_namespace ?? "", project: m.project ?? "", sync, health, phase, groups };
}

const rank = (r) => Math.min(...[...r.groups].map((g) => ORDER[g] ?? 99), 99);

// Prometheus answer -> rows, most urgent first, then by name and cluster.
export function rowsFrom(names, answer) {
  const result = answer?.status === "success" && Array.isArray(answer?.data?.result) ? answer.data.result : [];
  return result.map((x) => toRow(names, x)).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name) || a.cluster.localeCompare(b.cluster));
}

export const filterRows = (rows, on) => rows.filter((r) => [...r.groups].some((g) => on.has(g)));
