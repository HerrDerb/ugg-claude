// Hotkey and palette target for the Argo CD dashboard (ugg-argocd). In the ugg layout it switches
// the work stack to the dashboard and back; in any other layout it opens the dashboard as a window
// and closes it again (toggle-core.js). It runs one command, so it's a self-closing popup.
import { View, div } from "gpui-kit";
import { props, closeOverlay, openOverlay, checking, theme, run, layout, shared, setShared } from "herdr";
import { toggleAction } from "./toggle-core.js";

const NAME = "ugg-argocd-toggle";
const MOD = "ugg-argocd";
const CHILD = "argocd";
const LABEL = "🐙 Argo CD…";
const WINDOW = `${MOD}.window`; // shared: the dashboard window's overlay id, while one is open

export default class Toggle extends View {
  init(_props, cx) {
    if (checking()) return;
    const close = () => { const ov = props()?.overlay; ov ? closeOverlay(ov) : run("mod.open", { name: NAME }); };
    const a = toggleAction(layout(), CHILD, shared(WINDOW) ?? null);
    if (a.do === "close-window") { closeOverlay(a.id); setShared(WINDOW, null); return close(); }
    if (a.do === "open-window") setShared(WINDOW, openOverlay({ mod: MOD, kind: "window", key: MOD, width: 0.85, height: 0.85 }));
    else run("layout.select", { stack: "work-stack", child: a.child });
    if (a.do === "select" && a.child === "work") return close();
    // Once shown, the dashboard takes the keyboard. Before closing: closing cancels this copy's timers.
    cx.timer.after(80, () => { try { run(`${MOD}.focus`); } finally { close(); } });
  }

  render() {
    const t = theme();
    return div().size_full().px(12).py(10).bg(t.popover).text_color(t.muted).text_size(12.5).child(LABEL);
  }
}
