// Ugg space groups: collapsible groups in ugg-spaces. Ugg sync copies this file and
// groups-core.js next to ugg-spaces/main.js and patches grouped() to call uggGroupRows().
//
// Spaces in no group come first, then each group under a header (click folds it).
// While a space is dragged: drop on a header to join that group, on "No group" to leave
// its group, on "+ New group" to name a new one (ugg-group-name). Dropping on a row
// still only reorders, as in Herdr's spaces. A worktree moves with its main checkout.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { shared, setShared, spaces, machines, openOverlay } from "herdr";
import { normalize, arrange, assign, toggleFold, prune, owner } from "./groups-core.js";

export const KEY = "ugg.groups";
const RAIL_CELL = 32;

// Forgets closed spaces, but only once every machine's spaces are known:
// a space that is still loading is not gone.
function current() {
  const state = normalize(shared(KEY));
  if (!machines().every((m) => m.layout === "ready")) return state;
  const next = prune(state, new Set(spaces().map((s) => s.id)));
  if (next !== state) setShared(KEY, next);
  return next;
}

// A drop target: lights up while a dragged space is over it, acts on release.
function target(view, el, key, drop) {
  return el
    .on_mouse_move((_e, cx) => {
      if (view.pressed === null || (view.over === null && view.overGroup === key)) return;
      view.over = null;
      view.overGroup = key;
      cx.notify();
    })
    .on_mouse_up("left", (_e, cx) => {
      if (view.pressed !== null) drop();
      view.pressed = null;
      view.over = null;
      view.overGroup = null;
      cx.notify();
    });
}

const hot = (view, key) => view.pressed !== null && view.over === null && view.overGroup === key;

// Returns the list's children for these rows (one machine's, or all) and where the active
// space landed among them (-1: not drawn), which the spaces mod scrolls into view.
export function uggGroupRows(view, rows, draw, t, collapsed, machine) {
  const state = current();
  const { loose, groups } = arrange(rows, state);
  const mk = machine ?? "local";
  const dragged = !collapsed && view.pressed !== null && rows.some((r) => r.w.id === view.pressed);
  const from = dragged ? owner(rows, view.pressed) : null;
  const move = (name) => setShared(KEY, assign(normalize(shared(KEY)), from, name));
  const items = [];
  let activeAt = -1;
  const add = (r) => { if (r.w.active) activeAt = items.length; items.push(draw(r)); };

  const zone = (key, text, drop) => target(view, h_flex().id(key).h(26).flex_none().px(8).gap(7).items_center().rounded(7)
    .border_1().border_color(hot(view, key) ? t.accent : t.dim)
    .text_size(11.5).text_color(hot(view, key) ? t.foreground : t.dim)
    .child(text), key, drop);

  if (dragged && groups.some((g) => g.rows.some((r) => r.w.id === from)))
    items.push(zone(`ugg-nogroup-${mk}`, "No group", () => move(null)));
  loose.forEach(add);

  groups.forEach((g, i) => {
    const key = `ugg-group-${mk}-${i}`;
    const fold = () => setShared(KEY, toggleFold(normalize(shared(KEY)), g.name));
    if (g.folded && g.rows.some((r) => r.w.active)) activeAt = items.length;
    if (collapsed) {
      items.push(h_flex().flex_none().justify_center().child(h_flex().id(key).mt(4).w(RAIL_CELL).h(16).rounded(6)
        .justify_center().items_center().gap(2).cursor_pointer().hover((s) => s.bg(t.hover))
        .tooltip(`${g.name} (${g.rows.length})`).on_click((_e, cx) => { fold(); cx.notify(); })
        .text_size(9.5).text_color(t.dim)
        .child([...g.name][0]?.toUpperCase() ?? "?")
        .child(svg(`mods/workspace-chrome/chevron-${g.folded ? "right" : "down"}.svg`).size(8).flex_none())));
    } else {
      const on = hot(view, key);
      items.push(target(view, h_flex().id(key).mt(6).h(26).flex_none().px(8).gap(7).items_center().rounded(7)
        .text_size(11).text_color(on ? t.foreground : t.dim).cursor_pointer()
        .when(on, (el) => el.bg(t.selected)).when(!on, (el) => el.hover((s) => s.bg(t.hover)))
        .on_click((_e, cx) => { fold(); cx.notify(); })
        .child(svg(`mods/workspace-chrome/chevron-${g.folded ? "right" : "down"}.svg`).size(11).flex_none())
        .child(div().flex_1().min_w(0).truncate().child(g.name))
        .child(div().flex_none().child(String(g.rows.length))), key, () => move(g.name)));
    }
    if (!g.folded) g.rows.forEach(add);
  });

  if (dragged)
    items.push(zone(`ugg-newgroup-${mk}`, "＋ New group", () =>
      openOverlay({ mod: "ugg-group-name", kind: "dialog", width: 380, height: 200, props: { space: from } })));
  return { items, activeAt };
}
