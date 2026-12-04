// node --test mods/ugg-argocd/argocd-core.test.js
// Made-up answers shaped like Prometheus' /api/v1/query for `argocd_app_info`. Hosts and names are invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { toRow, rowsFrom, filterRows, clusterOf, DEFAULT_FILTER, GROUPS } from "./argocd-core.js";

const DEV = "https://aks-acme-dev-0a1b2c.hcp.westeurope.azmk8s.io:443";
const EU = "https://aks-acme-eu-3d4e5f.hcp.westeurope.azmk8s.io:443";
// Cluster names come from the local config (~/.config/ugg/argocd.json "clusters"): a part of the host -> a name.
const NAMES = { "kubernetes.default.svc": "ops", "acme-dev": "dev", "acme-eu": "eu" };
const info = (name, { sync = "Synced", health = "Healthy", phase = "Succeeded", server = DEV, ns = `${name}-ns`, project = "shop" } = {}) => ({
  metric: { __name__: "argocd_app_info", name, project, sync_status: sync, health_status: health, phase, dest_server: server, dest_namespace: ns, autosync_enabled: "true" },
  value: [1796395695.01, "1"],
});
const answer = (...result) => ({ status: "success", data: { resultType: "vector", result } });

test("the target cluster's name comes from the configured host parts; unknown hosts show as their host", () => {
  assert.equal(clusterOf("https://kubernetes.default.svc", NAMES), "ops");
  assert.equal(clusterOf(DEV, NAMES), "dev");
  assert.equal(clusterOf(EU, NAMES), "eu");
  assert.equal(clusterOf("https://other.example:6443", NAMES), "other.example");
  // without a config: in-cluster is called in-cluster, the rest by host
  assert.equal(clusterOf("https://kubernetes.default.svc"), "in-cluster");
  assert.equal(clusterOf(DEV), "aks-acme-dev-0a1b2c.hcp.westeurope.azmk8s.io");
});

test("a calm app is calm and nothing else", () => {
  const r = toRow(NAMES, info("shop-api"));
  assert.deepEqual([...r.groups], ["healthy"]);
  assert.equal(r.cluster, "dev");
  assert.equal(r.ns, "shop-api-ns");
  assert.equal(r.project, "shop");
});

test("a running sync is syncing; Progressing health is progressing; OutOfSync is out of sync", () => {
  assert.deepEqual([...toRow(NAMES, info("a", { phase: "Running", health: "Progressing", sync: "OutOfSync" })).groups].sort(), ["outofsync", "progressing", "syncing"]);
  assert.deepEqual([...toRow(NAMES, info("b", { phase: "Terminating" })).groups], ["syncing"]);
});

test("errors: degraded or missing health, or a failed or errored sync", () => {
  for (const o of [{ health: "Degraded" }, { health: "Missing" }, { phase: "Failed" }, { phase: "Error" }])
    assert.ok(toRow(NAMES, info("x", o)).groups.has("error"), JSON.stringify(o));
  assert.ok(!toRow(NAMES, info("y", { health: "Suspended" })).groups.has("error"));
});

test("the default filter shows errors, syncing and progressing; calm and merely out-of-sync apps are hidden", () => {
  assert.deepEqual([...DEFAULT_FILTER].sort(), ["error", "progressing", "syncing"]);
  const rows = rowsFrom(NAMES, answer(info("calm"), info("drift", { sync: "OutOfSync" }), info("moving", { health: "Progressing" }), info("broken", { health: "Degraded" })));
  assert.deepEqual(filterRows(rows, new Set(DEFAULT_FILTER)).map((r) => r.name), ["broken", "moving"]);
  assert.deepEqual(filterRows(rows, new Set(["outofsync"])).map((r) => r.name), ["drift"]);
  assert.equal(filterRows(rows, new Set(GROUPS.map((g) => g.id))).length, 4);
});

test("rows: errors first, then syncing, progressing, out of sync, calm; then by name and cluster", () => {
  const rows = rowsFrom(NAMES, answer(
    info("zeta"), info("beta", { health: "Progressing" }), info("alpha", { phase: "Running" }),
    info("gamma", { health: "Degraded", server: EU }), info("delta", { sync: "OutOfSync", server: EU }), info("alpha", { server: EU }),
  ));
  assert.deepEqual(rows.map((r) => `${r.cluster}/${r.name}`), ["eu/gamma", "dev/alpha", "dev/beta", "eu/delta", "eu/alpha", "dev/zeta"]);
});

test("a failed or odd answer gives no rows, not a crash", () => {
  assert.deepEqual(rowsFrom(NAMES, { status: "error", error: "bad query" }), []);
  assert.deepEqual(rowsFrom(NAMES, null), []);
});
