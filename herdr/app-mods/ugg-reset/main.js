// Ugg reset: put a main-checkout space back on a clean, fresh main.
// ugg-menu opens it as a dialog with props { space }: it shows what will be lost and asks.
// On yes it closes and opens itself again as an invisible window with { space, run: true },
// which runs git fetch, git checkout -f <main>, git reset --hard origin/<main> and reports by toast.
// Uncommitted tracked changes and unpushed commits on main are lost; the old branch and untracked files stay.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, openOverlay, closeOverlay, theme, spaces, panes, agents, exec, notify, checking } from "herdr";

// Where a space is now: its first terminal's live folder, else where it was made (as the menu does).
function place(s) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return panes().find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}

async function git(args, cwd, on, timeout = 30000) {
  const r = await exec("git", args, { cwd, on, timeout }).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
  return { ok: r.code === 0, out: (r.stdout || "").trim(), err: (r.stderr || r.stdout || "").trim() };
}

export async function mainBranch(root, on) {
  const head = await git(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], root, on);
  if (head.ok && head.out) return head.out.replace(/^origin\//, "");
  for (const name of ["main", "master"])
    for (const ref of [`refs/remotes/origin/${name}`, `refs/heads/${name}`])
      if ((await git(["rev-parse", "--verify", "-q", ref], root, on)).ok) return name;
  return "main";
}

async function reset(root, on, branch) {
  for (const [label, args, timeout] of [
    ["fetch", ["fetch", "-q", "origin", branch], 120000],
    ["checkout", ["checkout", "-f", branch]],
    ["reset", ["reset", "--hard", "-q", `origin/${branch}`]],
  ]) {
    const r = await git(args, root, on, timeout);
    if (!r.ok) throw new Error(`git ${label}: ${r.err.slice(0, 300)}`);
  }
}

export default class UggReset extends View {
  init(_props, cx) {
    const p = props() ?? {};
    const space = spaces().find((s) => s.id === p.space);
    this.space = space;
    if (p.run) return this.runner(p, cx);

    this.handle = cx.focus_handle();
    this.handle.focus();
    this.state = "looking"; // looking | ask | failed
    this.info = {};
    if (!space || checking()) { this.state = space ? "ask" : "failed"; this.info.error = space ? "" : "space gone"; return; }
    cx.spawn(async (cx) => {
      const on = space.machine;
      const top = await git(["rev-parse", "--show-toplevel"], place(space), on);
      if (!top.ok) { this.state = "failed"; this.info.error = "not a git checkout"; cx.notify(); return; }
      const root = top.out;
      const [branch, current, dirty] = await Promise.all([
        mainBranch(root, on),
        git(["branch", "--show-current"], root, on),
        git(["status", "--porcelain", "--untracked-files=no"], root, on),
      ]);
      const unpushed = await git(["rev-list", "--count", `origin/${branch}..refs/heads/${branch}`], root, on);
      this.info = {
        root, on, branch, current: current.out || "detached",
        dirty: dirty.ok ? dirty.out.split("\n").filter(Boolean).length : 0,
        unpushed: unpushed.ok ? Number(unpushed.out) || 0 : 0,
        working: agents().some((a) => a.space === space.id && a.status === "working"),
      };
      this.state = "ask";
      cx.notify();
    });
  }

  // The approved reset, in an invisible window so it outlives the dialog.
  runner(p, cx) {
    this.run = true;
    if (checking()) return;
    const name = this.space?.name ?? "Space";
    cx.spawn(async () => {
      try {
        await reset(p.root, p.on, p.branch);
        notify({ title: `🪨 ${name} reset to ${p.branch}`, body: "Clean and fresh. Ugg proud.", level: "success", timeout: 4000 });
      } catch (e) {
        notify({ title: `💥 ${name} not reset`, body: String(e?.message ?? e), level: "error", timeout: 8000 });
      }
      closeOverlay(props()?.overlay);
    });
  }

  go() {
    if (this.state !== "ask" || !this.info.root) return;
    const { root, on, branch } = this.info;
    openOverlay({ mod: "ugg-reset", kind: "window", frame: "none", width: 2, height: 2, props: { space: this.space.id, run: true, root, on, branch } });
    closeOverlay(props().overlay);
  }

  render(cx) {
    if (this.run) return div().id("ugg-reset-run").size_full();
    const t = theme();
    const i = this.info;
    const name = this.space?.name ?? "?";
    const button = (id, label, bg, fg, onClick) =>
      h_flex().id(id).h(32).px(14).items_center().rounded(8).border_1().border_color(id === "no" ? t.input : bg)
        .bg(bg).text_color(fg).cursor_pointer().hover((s) => s.opacity(0.88)).on_click(onClick).child(label);
    const warn = [
      i.dirty ? `${i.dirty} changed file${i.dirty === 1 ? "" : "s"} will be thrown away` : null,
      i.unpushed ? `${i.unpushed} unpushed commit${i.unpushed === 1 ? "" : "s"} on ${i.branch} will be lost` : null,
      i.working ? "an agent is working in this space" : null,
    ].filter(Boolean);
    const detail =
      this.state === "looking" ? "Ugg sniff the cave…"
      : this.state === "failed" ? `💥 ${i.error}`
      : `On ${i.current}. Ugg will run: git fetch, git checkout -f ${i.branch}, git reset --hard origin/${i.branch}. Old branch and untracked files stay.`;
    return v_flex()
      .id("ugg-reset")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "enter") this.state === "failed" ? closeOverlay(props().overlay) : this.go();
        else if (e.key === "escape") closeOverlay(props().overlay);
        else return;
        cx.stop_propagation();
      })
      .size_full().min_h(0).p(18).gap(10).rounded(8).bg(t.popover).text_color(t.foreground)
      .child(div().text_size(15).font_semibold().child(`Reset ${name} to ${i.branch ?? "main"}?`))
      .child(div().text_size(12.5).text_color(this.state === "failed" ? t.blocked : t.muted).child(detail))
      .when(this.state === "ask" && warn.length > 0, (el) =>
        el.child(div().text_size(12.5).text_color(t.blocked).child("⚠ " + warn.join(", "))))
      .child(div().flex_1())
      .child(h_flex().gap(8).justify_end()
        .child(button("no", this.state === "failed" ? "Close" : "Cancel", t.popover, t.foreground, () => closeOverlay(props().overlay)))
        .when(this.state === "ask", (el) => el.child(button("yes", "Reset", warn.length ? t.blocked : t.solid, t.solid_foreground, () => this.go()))));
  }
}
