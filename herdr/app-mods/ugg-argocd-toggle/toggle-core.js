// What a dashboard toggle does (ugg-prs-toggle, ugg-argocd-toggle: the same file in both).
// Plain JS, so node tests it: toggle-core.test.js.
//
// In the ugg layout the dashboard is a child of the "work-stack" (covering the tabs strip and
// all below): switch to it, or back to work. Any other layout: it opens as a window instead,
// and the toggle closes that window again (its overlay id kept in shared state by the caller).

function find(node, id) {
  if (node?.id === id) return node;
  for (const c of node?.children ?? []) { const f = find(c, id); if (f) return f; }
  return null;
}

export function toggleAction(layoutTree, child, windowId) {
  const stack = find(layoutTree, "work-stack");
  if (stack?.children?.some((c) => c?.id === child)) return { do: "select", child: stack.active === child ? "work" : child };
  return windowId ? { do: "close-window", id: windowId } : { do: "open-window" };
}
