// Ugg: runs Ugg sync once by hand (`herdr-app do mod.open --name ugg`, or the palette) and
// says what changed. On every start ugg-spaces runs the same sync by itself; see sync.js.

import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { props, closeOverlay, checking, theme, run } from "herdr";
import { uggSync } from "./sync.js";

export default class Ugg extends View {
  init(_props, cx) {
    this.text = "🪨 Ugg sync: carving clones…";
    if (checking()) return;
    cx.spawn(async (cx) => {
      const r = await uggSync((what) => { this.text = `🪨 Ugg sync: ${what}…`; cx.notify(); });
      this.text = r.problems.length ? "🔥 " + r.problems.join(" | ")
        : r.changed.length ? `🍖 carved ${r.changed.length}: ${r.changed.join(", ")}` : "🍖 all rocks in place";
      cx.notify();
      cx.timer.after(4000, () => { const ov = props()?.overlay; ov ? closeOverlay(ov) : run("mod.open", { name: "ugg" }); });
    });
  }

  render() {
    const t = theme();
    return v_flex().size_full().p(12).bg(t.popover).text_color(t.foreground).text_size(12.5)
      .child(div().child(this.text));
  }
}
