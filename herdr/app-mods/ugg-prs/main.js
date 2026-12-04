// Ugg PR dashboard: the pull requests githoot knows (its three judged bars), from githoot's local
// API (localApi=on in ~/.githoot/config.txt). In the ugg layout it lives in the "work-stack" next to
// the work column; anywhere else ugg-prs-toggle opens it as a window.
//
// githoot writes ~/.githoot/endpoint.json (port + per-run token) at start; it's a hint, never a
// fact: a refused connection or a 404 means githoot isn't running. A bar githoot doesn't know is
// shown as unknown, never as empty.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, home, readTextFile, run, layout, nextCommand, checking, exec, window, props, closeOverlay, setShared } from "herdr";
import { AXES, FILTERS, DEFAULT_FILTER, merge, filterRows, groupRows, tags, age, MINE_QUERY, withoutReviewer } from "./prs-core.js";

const ENDPOINT = () => `${home()}/.githoot/endpoint.json`.replace(/\\/g, "/");
const EVERY = 15000;
const MINE_EVERY = 120000; // gh asks GitHub itself: gently

function find(node, id) {
  if (node?.id === id) return node;
  for (const c of node?.children ?? []) { const f = find(c, id); if (f) return f; }
  return null;
}
// As a window (no work stack in the layout) it's shown while open; back closes the window.
const windowed = () => props()?.overlay ?? null;
const shown = () => !!windowed() || find(layout(), "work-stack")?.active === "prs";
const back = () => {
  const ov = windowed();
  if (ov) { closeOverlay(ov); setShared("ugg-prs.window", null); }
  else run("layout.select", { stack: "work-stack", child: "work" });
};
const clock = (ms) => new Date(ms).toTimeString().slice(0, 8);

// Only the forge's own https links, and no shell in between.
function openUrl(url) {
  if (!/^https:\/\/[^\s"'<>]+$/.test(url ?? "")) return;
  const p = window()?.platform;
  if (p === "windows") exec("rundll32", ["url.dll,FileProtocolHandler", url]);
  else exec(p === "macos" ? "open" : "xdg-open", [url]);
}

export default class Prs extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem("filter") ?? "null"); } catch {}
    this.on = new Set(Array.isArray(saved) ? saved : DEFAULT_FILTER);
    this.answers = {}; // axis -> last answer (kept on a 304)
    this.etags = {};
    this.rows = [];
    this.unknown = AXES.map((a) => a.id);
    this.error = null;
    this.at = 0;
    this.busy = false;
    this.mine = null; // my PRs without a reviewer (gh); null = not known
    this.mineError = null;
    this.mineAt = 0;
    this.mineBusy = false;
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "focus") { this.handle.focus(); this.reload(cx); if (Date.now() - this.mineAt >= 30000) this.reloadMine(cx); }
      }
    });
    this.reload(cx);
    this.reloadMine(cx);
    // Data, not animation: every 15 s, and only while shown. githoot answers 304 when nothing changed.
    cx.timer.every(1000, (cx) => {
      if (!shown()) return;
      if (Date.now() - this.at >= EVERY) this.reload(cx);
      if (Date.now() - this.mineAt >= MINE_EVERY) this.reloadMine(cx);
    });
  }

  // My open PRs nobody was asked to review, from gh (not in any githoot bar).
  reloadMine(cx) {
    if (this.mineBusy) return;
    this.mineBusy = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("gh", ["api", "graphql", "-f", `query=${MINE_QUERY}`], { timeout: 60000 });
        let rows = null;
        try { rows = r.code === 0 ? withoutReviewer(JSON.parse(r.stdout)) : null; } catch {}
        if (rows) { this.mine = rows; this.mineError = null; }
        else { this.mine = null; this.mineError = (r.stderr || r.stdout || `gh exit ${r.code}`).trim().split(/\r?\n/)[0]; }
      } catch (e) {
        this.mine = null;
        this.mineError = `gh: ${e?.message ?? e}`;
      } finally { this.mineBusy = false; this.mineAt = Date.now(); cx.notify(); }
    });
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
    let ep = null;
    try { ep = JSON.parse((await readTextFile(ENDPOINT())) ?? "null"); } catch {}
    if (!ep?.axes) { this.down("githoot isn't running with localApi=on (no endpoint.json)"); return; }
    if (ep.base_url !== this.base) { this.base = ep.base_url; this.answers = {}; this.etags = {}; } // a new run
    for (const { id } of AXES) {
      try {
        const res = await fetch(ep.axes[id], { headers: this.etags[id] ? { "If-None-Match": this.etags[id] } : {} });
        if (res.status === 304) continue;
        if (!res.ok) { this.down(`githoot answered ${res.status}: not running, or an old endpoint.json`); return; }
        this.answers[id] = await res.json();
        const tag = res.headers?.get?.("etag");
        if (tag) this.etags[id] = tag; else delete this.etags[id];
      } catch (e) {
        this.down(`githoot not reachable: ${e?.message ?? e}`);
        return;
      }
    }
    ({ rows: this.rows, unknown: this.unknown } = merge(this.answers));
    this.error = null;
  }

  down(why) {
    this.error = why;
    this.answers = {};
    this.etags = {};
    this.rows = [];
    this.unknown = AXES.map((a) => a.id);
  }

  toggle(id, cx) {
    this.on.has(id) ? this.on.delete(id) : this.on.add(id);
    localStorage.setItem("filter", JSON.stringify([...this.on]));
    cx.notify();
  }

  key(e, cx) {
    if (e.key === "escape" || e.key === "q") back();
    else if (e.key === "r") { this.reload(cx); this.reloadMine(cx); }
    else {
      const n = Number(e.key);
      if (n >= 1 && n <= FILTERS.length) this.toggle(FILTERS[n - 1].id, cx);
    }
  }

  render(cx) {
    const t = theme();
    const now = Date.now();
    const color = { "requested-reviews": t.blocked, "work-required": t.working, approved: t.ansi2, red: t.ansi1, conflict: t.ansi3, draft: t.dim, muted: t.dim };
    const count = (id) => this.rows.filter((r) => tags(r).has(id)).length;
    const rows = filterRows(this.rows, this.on);
    const button = (id, label, fn) => div().id(id).px(6).rounded(5).cursor_pointer().text_color(t.accent)
      .hover((el) => el.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); fn(cx); }).child(label);
    const label = (id) => AXES.find((a) => a.id === id)?.label ?? id;

    const head = h_flex().h(42).flex_none().px(14).gap(10).items_center().border_b_1().border_color(t.border)
      .child(div().text_color(t.foreground).font_weight(600).child("🦉 pull requests"))
      .child(div().text_color(t.muted).child(`${this.rows.length} from githoot`))
      .child(div().flex_1())
      .when(!!this.error, (el) => el.child(div().text_color(t.blocked).truncate().child(`🔥 ${this.error}`)))
      .when(!this.error && this.unknown.length > 0, (el) => el.child(div().text_color(t.working)
        .tooltip("githoot has no confirmed answer for these bars yet (first poll, or GitHub unreachable): not the same as empty")
        .child(`❓ githoot doesn't know: ${this.unknown.map(label).join(", ")}`)))
      .child(div().text_color(t.dim).child(this.at ? `updated ${clock(this.at)}` : "loading…"))
      .child(button("reload", "↻", (cx) => this.reload(cx)))
      .child(button("close", "✕", () => back()));

    const filters = h_flex().h(36).flex_none().px(14).gap(8).items_center()
      .children(FILTERS.map((f, i) => {
        const on = this.on.has(f.id);
        const unsure = this.unknown.includes(f.id);
        return h_flex().id(`f-${f.id}`).gap(6).px(10).h(24).items_center().rounded(12).cursor_pointer()
          .border_1().border_color(on ? color[f.id] : t.border).when(on, (el) => el.bg(t.raised))
          .text_color(on ? t.foreground : t.dim).hover((el) => el.bg(t.hover))
          .tooltip(`${on ? "Hide" : "Show"} ${f.label} (key ${i + 1})`)
          .on_click((_e, cx) => { cx.stop_propagation(); this.toggle(f.id, cx); })
          .child(div().text_color(color[f.id]).child("●"))
          .child(div().child(f.label))
          .child(div().text_color(t.muted).child(unsure ? "?" : String(count(f.id))));
      }));

    const checkMark = { success: ["✓", t.ansi2], pending: ["◌", t.working], expected: ["◌", t.working], failure: ["✗", t.ansi1], error: ["✗", t.ansi1], unknown: ["·", t.dim] };
    const verdict = { approved: ["✓", t.ansi2], changes_requested: ["±", t.ansi1], commented: ["💬", t.muted], dismissed: ["-", t.dim] };

    const prRow = (r) => {
        const [cm, cc] = checkMark[r.checks] ?? checkMark.unknown;
        const first = [...r.axes].sort((a, b) => AXES.findIndex((x) => x.id === a) - AXES.findIndex((x) => x.id === b))[0];
        const reviewers = [
          ...(r.verdicts ?? []).map((v) => { const [m, c] = verdict[v.state] ?? ["?", t.dim]; return div().text_color(c).tooltip(`${v.login}: ${v.state}`).child(`${m}${v.login}`); }),
          ...(r.pending_reviewers ?? []).map((p) => div().text_color(t.dim).tooltip(`waiting for ${p.kind} ${p.name}`).child(`◌${p.name}`)),
        ];
        return h_flex().id(`pr-${r.portal}-${r.key}`).h(30).gap(10).px(6).items_center().rounded(5).cursor_pointer()
          .when(!!r.muted, (el) => el.opacity(0.5))
          .hover((el) => el.bg(t.hover)).tooltip(`${r.url}: click to open`)
          .on_click(() => openUrl(r.url))
          .child(div().w(8).h(8).rounded(4).flex_none().bg(color[first] ?? t.muted))
          .child(div().w(190).flex_none().truncate().text_color(t.accent).child(`${r.repo.split("/").pop()}#${r.number}`))
          .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(`${r.is_draft ? "[draft] " : ""}${r.title}`))
          .when(!!r.conflicting, (el) => el.child(div().text_color(t.ansi3).tooltip("merge conflict").child("⚠ conflict")))
          .when((r.bot_review?.unresolved ?? 0) > 0, (el) => el.child(div().text_color(t.muted).tooltip(`${r.bot_review.name}: ${r.bot_review.unresolved} open comments`).child(`🤖${r.bot_review.unresolved}`)))
          .child(h_flex().gap(6).flex_none().text_size(11.5).children(reviewers))
          .child(div().w(18).flex_none().text_color(cc).tooltip(`checks: ${r.checks}`).child(cm))
          .child(div().w(90).flex_none().truncate().text_color(t.dim).child(r.author ?? ""))
          .child(div().w(34).flex_none().text_color(t.muted).child(age(r.updated_at, now)));
    };

    // Grouped by bar: a header with its count, then its PRs.
    const header = (g) => h_flex().id(`g-${g.id}`).h(30).mt(6).px(6).gap(8).items_center().border_b_1().border_color(t.border)
      .child(div().w(8).h(8).rounded(4).flex_none().bg(color[g.id] ?? t.muted))
      .child(div().text_color(t.foreground).font_weight(600).child(g.label))
      .child(div().text_color(t.muted).child(String(g.rows.length)));

    const hiddenMuted = this.on.has("muted") ? 0 : filterRows(this.rows, new Set([...this.on, "muted"])).length - rows.length;
    const empty = div().px(6).py(12).text_color(t.muted).child(
      this.error ? "Nothing to show while githoot can't be read." :
      !this.at ? "Ugg asks the owl…" :
      this.unknown.length === AXES.length ? "githoot hasn't confirmed any bar yet: give it a poll. 🦉" :
      hiddenMuted ? `Only muted PRs here (${hiddenMuted}): switch on "muted" (key 7) to see them. 🔇` :
      this.on.size ? "Nothing matches the filter. 🍖" : "Every filter is off: switch one on above.");

    // Below githoot's groups: my PRs nobody was asked to review (gh).
    const mineHeader = h_flex().id("g-mine").h(30).mt(14).px(6).gap(8).items_center().border_b_1().border_color(t.border)
      .tooltip("Your open PRs with no review requested and no human review (a Copilot review doesn't count). From gh, every 2 min while shown.")
      .child(div().w(8).h(8).rounded(4).flex_none().bg(t.accent))
      .child(div().text_color(t.foreground).font_weight(600).child("mine, no reviewer"))
      .child(div().text_color(t.muted).child(this.mine ? String(this.mine.length) : "?"))
      .child(div().flex_1())
      .child(div().text_size(11).text_color(t.dim).child(this.mineAt ? `gh ${clock(this.mineAt)}` : "asking gh…"));
    const mineRow = (r) => h_flex().id(`mine-${r.key}`).h(28).gap(10).px(6).items_center().rounded(5).cursor_pointer()
      .hover((el) => el.bg(t.hover)).tooltip(`${r.url}: click to open`).on_click(() => openUrl(r.url))
      .child(div().w(8).flex_none())
      .child(div().w(190).flex_none().truncate().text_color(t.accent).child(`${r.repo.split("/").pop()}#${r.number}`))
      .child(div().flex_1().min_w(0).truncate().text_color(r.is_draft ? t.dim : t.foreground).child(`${r.is_draft ? "[draft] " : ""}${r.title}`))
      .child(div().w(150).flex_none().truncate().text_color(t.dim).child(r.repo.split("/")[0]))
      .child(div().w(34).flex_none().text_color(t.muted).child(age(r.updated_at, now)));
    const mineBody = this.mine ? (this.mine.length ? this.mine.map(mineRow) : [div().px(6).py(8).text_color(t.muted).child("Every PR of yours has a reviewer. 🍖")])
      : [div().px(6).py(8).text_color(this.mineError ? t.blocked : t.muted).child(this.mineError ? `🔥 ${this.mineError}` : "Ugg asks gh…")];

    const list = v_flex().id("prs").flex_1().min_h(0).overflow_y_scroll().px(14).py(6).gap(2)
      .children(rows.length ? groupRows(rows).flatMap((g) => [header(g), ...g.rows.map(prRow)]) : [empty])
      .child(mineHeader).children(mineBody);

    const foot = h_flex().h(28).flex_none().px(14).gap(14).items_center().text_size(11).border_t_1().border_color(t.border).text_color(t.dim)
      .child(div().child("githoot local API every 15 s · gh every 2 min · only while shown · click a PR to open it"))
      .child(div().flex_1())
      .child(div().child(`1-${FILTERS.length} filters · r reload · Esc back`));

    return v_flex().id("ugg-prs").size_full().bg(t.canvas).text_size(12.5)
      .track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .on_mouse_down("left", () => this.handle.focus())
      .child(head).child(filters).child(list).child(foot);
  }
}
