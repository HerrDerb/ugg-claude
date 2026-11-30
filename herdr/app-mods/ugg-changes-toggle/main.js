// Hotkey target: shows the right-hand panel on Changes, or hides it when Changes is already showing.
// A key runs one command; this needs two (select stack child + show), so it lives in a self-closing mod.
import { View, div } from "gpui-kit";
import { props, closeOverlay, checking, theme, run, layout } from "herdr";

const NAME = "ugg-changes-toggle";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

export default class UggChangesToggle extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async () => {
      try {
        const root = layout(), panel = find(root, "panel"), body = find(root, "panel-body");
        if (!panel || !body) return; // Layout without the right-hand panel: nothing to toggle.
        if (!panel.hidden && body.active === "changes") run("layout.hide", { id: "panel" });
        else { run("layout.select", { stack: "panel-body", child: "changes" }); run("layout.show", { id: "panel" }); }
      } finally {
        const ov = props()?.overlay;
        ov ? closeOverlay(ov) : run("mod.open", { name: NAME });
      }
    });
  }

  render() {
    const t = theme();
    return div().size_full().px(12).py(10).bg(t.popover).text_color(t.muted).text_size(12.5).child("🪨 Changes…");
  }
}
