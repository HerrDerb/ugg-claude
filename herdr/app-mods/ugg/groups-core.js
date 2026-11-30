// Ugg space groups: the plain logic, no herdr or gpui imports, so node can test it
// (node --test mods/ugg/groups-core.test.js).
//
// State, kept in shared("ugg.groups"):
//   order:  group names, in the order they are drawn
//   of:     space id -> group name (a space not in here is in no group)
//   folded: group names that are folded
// A group lives only while a space is in it.

export function normalize(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  return {
    order: Array.isArray(s.order) ? s.order.filter((n) => typeof n === "string") : [],
    of: s.of && typeof s.of === "object" && !Array.isArray(s.of) ? { ...s.of } : {},
    folded: Array.isArray(s.folded) ? s.folded.filter((n) => typeof n === "string") : [],
  };
}

// Drops groups no space is in, and memberships of groups that aren't listed.
function tidy(s) {
  const used = new Set(Object.values(s.of));
  const order = s.order.filter((n) => used.has(n));
  const listed = new Set(order);
  const of = Object.fromEntries(Object.entries(s.of).filter(([, n]) => listed.has(n)));
  return { order, of, folded: s.folded.filter((n) => listed.has(n)) };
}

// rows: the spaces mod's ordered() rows ({ w, tree }); a worktree row (tree set)
// follows the main checkout above it, so the tree stays together.
export function arrange(rows, state) {
  const listed = new Set(state.order);
  const loose = [];
  const by = new Map(state.order.map((n) => [n, []]));
  let parent = null;
  for (const r of rows) {
    const g = r.tree ? parent : (listed.has(state.of[r.w.id]) ? state.of[r.w.id] : null);
    if (!r.tree) parent = g;
    (g ? by.get(g) : loose).push(r);
  }
  const folded = new Set(state.folded);
  const groups = state.order.filter((n) => by.get(n).length).map((name) => ({ name, folded: folded.has(name), rows: by.get(name) }));
  return { loose, groups };
}

// The space whose group a row shows: a worktree row's main checkout, else itself.
export function owner(rows, id) {
  const at = rows.findIndex((r) => r.w.id === id);
  if (at < 0) return id;
  for (let i = at; i >= 0; i--) if (!rows[i].tree) return rows[i].w.id;
  return id;
}

// Puts a space in a group (a new name adds the group at the end), or in none (null or blank).
export function assign(state, id, name) {
  const s = normalize(state);
  const n = typeof name === "string" ? name.trim() : "";
  if (n) {
    s.of[id] = n;
    if (!s.order.includes(n)) s.order.push(n);
  } else delete s.of[id];
  return tidy(s);
}

export function toggleFold(state, name) {
  const s = normalize(state);
  s.folded = s.folded.includes(name) ? s.folded.filter((n) => n !== name) : [...s.folded, name];
  return s;
}

// Forgets spaces that are gone. The same object back when nothing changed.
export function prune(state, live) {
  const gone = Object.keys(state.of).filter((id) => !live.has(id));
  if (!gone.length) return state;
  const s = normalize(state);
  for (const id of gone) delete s.of[id];
  return tidy(s);
}
