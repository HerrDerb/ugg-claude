// Ugg Argo CD dashboard: the state of every Argo CD app, from the metric argocd_app_info in the
// Prometheus that scrapes Argo CD, read through Grafana. In the ugg layout it lives in the
// "work-stack" next to the work column; anywhere else ugg-argocd-toggle opens it as a window.
//
// Local setup, kept out of the mods folder on purpose so it never travels with a mod:
//   ~/.config/ugg/grafana-token  a Grafana token (service account, Viewer)
//   ~/.config/ugg/argocd.json    { "grafana": "<url>", "datasource": "<Prometheus uid>",
//                                  "clusters": { "<part of dest server>": "<short name>" } }

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, home, readTextFile, run, layout, nextCommand, checking, props, closeOverlay, setShared } from "herdr";
import { rowsFrom, filterRows, GROUPS, DEFAULT_FILTER } from "./argocd-core.js";

const QUERY = "argocd_app_info";
const EVERY = 15000;
const CONF = () => `${home()}/.config/ugg`.replace(/[\\]/g, "/");
const TOKEN = () => `${CONF()}/grafana-token`;
const CONFIG = () => `${CONF()}/argocd.json`;

function find(node, id) {
  if (node?.id === id) return node;
  for (const c of node?.children ?? []) { const f = find(c, id); if (f) return f; }
  return null;
}
// As a window (no work stack in the layout) it's shown while open; back closes the window.
const windowed = () => props()?.overlay ?? null;
const shown = () => !!windowed() || find(layout(), "work-stack")?.active === "argocd";
const back = () => {
  const ov = windowed();
  if (ov) { closeOverlay(ov); setShared("ugg-argocd.window", null); }
  else run("layout.select", { stack: "work-stack", child: "work" });
};
const clock = (ms) => new Date(ms).toTimeString().slice(0, 8);

export default class Argocd extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem("filter") ?? "null"); } catch {}
    this.on = new Set(Array.isArray(saved) ? saved : DEFAULT_FILTER);
    this.rows = [];
    this.error = null;
    this.at = 0; // when the last answer came
    this.busy = false;
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "focus") { this.handle.focus(); this.reload(cx); }
      }
    });
    this.reload(cx);
    // Data, not animation: every 15 s, and only while the dashboard is on screen.
    cx.timer.every(1000, (cx) => { if (shown() && Date.now() - this.at >= EVERY) this.reload(cx); });
  }

  // In a task of its own: an event handler's cx is gone after an await.
  reload(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try { await this.load(); } finally { this.busy = false; this.at = Date.now(); cx.notify(); }
    });
  }

  async load() {
    const token = (await readTextFile(TOKEN()))?.trim();
    if (!token) { this.error = `No Grafana token in ${TOKEN()}`; return; }
    let cfg = null;
    try { cfg = JSON.parse((await readTextFile(CONFIG())) ?? "null"); } catch {}
    if (!cfg?.grafana || !cfg?.datasource) { this.error = `No "grafana" and "datasource" in ${CONFIG()}`; return; }
    try {
      const base = String(cfg.grafana).replace(/[/]+$/, "");
      const url = `${base}/api/datasources/proxy/uid/${encodeURIComponent(cfg.datasource)}/api/v1/query?query=${encodeURIComponent(QUERY)}`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) { this.error = `Grafana answered ${res.status}${res.status === 401 ? ": token expired or wrong" : ""}`; return; }
      const answer = await res.json();
      if (answer?.status !== "success") { this.error = `Prometheus: ${answer?.error ?? "no answer"}`; return; }
      this.rows = rowsFrom(cfg.clusters ?? {}, answer);
      this.error = null;
    } catch (e) {
      this.error = `Grafana not reachable: ${e?.message ?? e}`;
    }
  }

  toggle(id, cx) {
    this.on.has(id) ? this.on.delete(id) : this.on.add(id);
    localStorage.setItem("filter", JSON.stringify([...this.on]));
    cx.notify();
  }

  key(e, cx) {
    if (e.key === "escape" || e.key === "q") back();
    else if (e.key === "r") this.reload(cx);
    else {
      const n = Number(e.key);
      if (n >= 1 && n <= GROUPS.length) this.toggle(GROUPS[n - 1].id, cx);
    }
  }

  render(cx) {
    const t = theme();
    const color = { error: t.blocked, syncing: t.accent, progressing: t.working, outofsync: t.ansi3, healthy: t.ansi2 };
    const count = (id) => this.rows.filter((r) => r.groups.has(id)).length;
    const rows = filterRows(this.rows, this.on);
    const button = (id, label, fn) => div().id(id).px(6).rounded(5).cursor_pointer().text_color(t.accent)
      .hover((el) => el.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); fn(cx); }).child(label);

    const head = h_flex().h(42).flex_none().px(14).gap(10).items_center().border_b_1().border_color(t.border)
      .child(div().text_color(t.foreground).font_weight(600).child("🐙 argo cd"))
      .child(div().text_color(t.muted).child(`${this.rows.length} apps`))
      .child(div().flex_1())
      .when(!!this.error, (el) => el.child(div().text_color(t.blocked).truncate().child(`🔥 ${this.error}`)))
      .child(div().text_color(t.dim).child(this.at ? `updated ${clock(this.at)}` : "loading…"))
      .child(button("reload", "↻", (cx) => this.reload(cx)))
      .child(button("close", "✕", () => back()));

    const filters = h_flex().h(36).flex_none().px(14).gap(8).items_center()
      .children(GROUPS.map((g, i) => {
        const on = this.on.has(g.id);
        return h_flex().id(`f-${g.id}`).gap(6).px(10).h(24).items_center().rounded(12).cursor_pointer()
          .border_1().border_color(on ? color[g.id] : t.border).when(on, (el) => el.bg(t.raised))
          .text_color(on ? t.foreground : t.dim).hover((el) => el.bg(t.hover))
          .tooltip(`${on ? "Hide" : "Show"} ${g.label} (key ${i + 1})`)
          .on_click((_e, cx) => { cx.stop_propagation(); this.toggle(g.id, cx); })
          .child(div().text_color(color[g.id]).child("●"))
          .child(div().child(g.label))
          .child(div().text_color(t.muted).child(String(count(g.id))));
      }));

    const badge = (text, c) => div().px(7).rounded(5).border_1().border_color(c).text_color(c).text_size(11.5).child(text);
    const syncColor = (s) => (s === "Synced" ? t.ansi2 : s === "OutOfSync" ? t.ansi3 : t.muted);
    const healthColor = (h) => ({ Healthy: t.ansi2, Progressing: t.working, Degraded: t.blocked, Missing: t.blocked, Suspended: t.muted }[h] ?? t.muted);

    const list = v_flex().id("apps").flex_1().min_h(0).overflow_y_scroll().px(14).py(6).gap(2)
      .children(rows.map((r) => h_flex().id(`app-${r.key}`).h(28).gap(10).px(6).items_center().rounded(5).hover((el) => el.bg(t.hover))
        .child(div().w(8).h(8).rounded(4).flex_none().bg(color[[...r.groups].sort((a, b) => GROUPS.findIndex((g) => g.id === a) - GROUPS.findIndex((g) => g.id === b))[0]] ?? t.muted))
        .child(div().w(280).flex_none().truncate().text_color(t.foreground).child(r.name))
        .child(div().w(44).flex_none().text_color(t.accent).child(r.cluster))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(`${r.ns}${r.project ? ` · ${r.project}` : ""}`))
        .when(r.groups.has("syncing"), (el) => el.child(div().text_color(t.accent).child(`⟳ ${r.phase}`)))
        .when(r.phase === "Failed" || r.phase === "Error", (el) => el.child(div().text_color(t.blocked).child(`✗ sync ${r.phase}`)))
        .child(badge(r.sync, syncColor(r.sync)))
        .child(badge(r.health, healthColor(r.health)))));

    const empty = div().p(24).text_color(t.muted).child(
      this.error ? "Nothing to show while Grafana can't be read." :
      !this.at ? "Ugg asks Grafana…" :
      this.on.size ? "All quiet: nothing matches the filter. 🍖" : "Every filter is off: switch one on above.");

    const foot = h_flex().h(28).flex_none().px(14).gap(14).items_center().text_size(11).border_t_1().border_color(t.border).text_color(t.dim)
      .child(div().child("argocd_app_info via Grafana · every 15 s while shown"))
      .child(div().flex_1())
      .child(div().child("1-5 filters · r reload · Esc back"));

    return v_flex().id("ugg-argocd").size_full().bg(t.canvas).text_size(12.5)
      .track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .on_mouse_down("left", () => this.handle.focus())
      .child(head).child(filters).child(rows.length ? list : empty).child(foot);
  }
}
