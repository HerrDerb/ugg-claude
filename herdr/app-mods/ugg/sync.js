// Ugg sync: rebuild Ugg's clones from Herdr's shipped files, on every start.
//
// Herdr rewrites its shipped mods and layouts on every start, and edits to them don't stick.
// So Ugg never edits them: it clones them here, patches the clone, and does that again each
// start (ugg-spaces calls uggSync() in init), so the clones always follow the current Herdr.
//
//   menu   -> ugg-menu    + "Reset to main" on main-checkout spaces (opens ugg-reset: approve, then it runs in the background)
//   spaces -> ugg-spaces  right-click opens ugg-menu; runs this sync on start
//                         + collapsible space groups (groups.js, groups-core.js copied along)
//   layouts/main.json -> layouts/ugg.json  with ugg-spaces in place of spaces
//   herdr TUI config.toml [[keys.command]] plugin actions -> keys.json + one ugg-act-* mod each
//
// Files are written only when their text changes, so the reload a write causes ends here.
// The source of truth is mods/ugg/; ugg-spaces and ugg-act-* get copies of these files.

import { appHome, home, readTextFile, writeTextFile, notify, run, shared } from "herdr";
import * as fs from "fs/promises";

const SEP = "/";
const MANAGED = "mod.open:ugg-act-"; // keys.json values Ugg owns (and may remove)

const join = (...p) => p.join(SEP).replace(/[\\/]+/g, SEP);
const windows = () => /^[A-Za-z]:[\\/]/.test(home());

async function put(path, text, changed) {
  const old = await readTextFile(path);
  if (old === text) return;
  await writeTextFile(path, text, old);
  changed.push(path.slice(appHome().length + 1));
}

async function ensureDir(path) {
  try { await fs.mkdir(path, { recursive: true }); } catch {}
}

// Every patch must apply exactly once, or the clone is left as it was (old but working).
function patch(text, edits, what) {
  text = text.replace(/\r\n/g, "\n"); // Herdr ships CRLF on Windows
  for (const [from, to, optional] of edits) {
    const n = text.split(from).length - 1;
    if (n !== 1) {
      if (optional) continue;
      throw new Error(`${what}: expected one "${from.slice(0, 50)}", found ${n}. Herdr changed it; Ugg needs a new patch.`);
    }
    text = text.replace(from, () => to);
  }
  return text;
}

// ---- menu -> ugg-menu -------------------------------------------------------

function menuClone(src) {
  return patch(src, [
    ['        ["Close", "space.close", { id: tg.id }],',
     '        ...(git === "main" ? [["Reset to main", "ugg-reset", { space: tg.id }]] : []),\n' +
     '        ["Close", "space.close", { id: tg.id }],'],
    ['    if (it[1] === "worktree") openOverlay(',
     '    if (it[1] === "ugg-reset") openOverlay({ mod: "ugg-reset", kind: "dialog", width: 470, height: 250, props: it[2] });\n' +
     '    else if (it[1] === "worktree") openOverlay('],
    ['command === "worktree" ? "git-branch"', '(command === "worktree" || command === "ugg-reset") ? "git-branch"', true],
  ], "menu");
}

// ---- spaces -> ugg-spaces ---------------------------------------------------

function spacesClone(src) {
  return 'import { uggSync } from "./ugg-sync.js";\nimport { checking as uggChecking } from "herdr";\nimport { uggGroupRows } from "./groups.js";\n' + patch(src, [
    ['openOverlay({ mod: "menu", kind: "popup"', 'openOverlay({ mod: "ugg-menu", kind: "popup"'],
    ['  init(_props, cx) {\n',
     '  init(_props, cx) {\n    if (!uggChecking()) cx.spawn(async () => { await uggSync(); });\n'],
    // Space groups (groups.js): the rows of one machine, or of all, go through uggGroupRows.
    ['      this.activeAt = rows.findIndex(r => r.w.active);\n      return rows.map(draw);\n',
     '      const ugg = uggGroupRows(this, rows, draw, t, collapsed, null);\n      this.activeAt = ugg.activeAt;\n      return ugg.items;\n'],
    ['      const items = [cell(head), ...guidance, ...(folded ? [] : mine.length ? mine.map(draw) :',
     '      const uggM = uggGroupRows(this, mine, draw, t, collapsed, m);\n      const items = [cell(head), ...guidance, ...(folded ? [] : mine.length ? uggM.items :'],
    ['const first = folded ? -1 : mine.findIndex(r => r.w.active);', 'const first = folded ? -1 : uggM.activeAt;'],
  ], "spaces");
}

// ---- layouts/main.json -> layouts/ugg.json ----------------------------------

function layoutClone(text) {
  const tree = JSON.parse(text);
  let swapped = 0;
  const walk = (n) => {
    if (n?.content?.mod === "spaces") { n.content.mod = "ugg-spaces"; swapped++; }
    for (const c of n?.children ?? []) walk(c);
    for (const f of n?.floating ?? []) walk(f);
  };
  walk(tree);
  if (!swapped) throw new Error("layout main: no spaces block found");
  return JSON.stringify(tree, null, 2) + "\n";
}

// ---- herdr TUI keys -> keys.json --------------------------------------------

function tuiConfigPath() {
  return windows() ? join(home(), "AppData", "Roaming", "herdr", "config.toml") : join(home(), ".config", "herdr", "config.toml");
}

function tuiPluginsPath() {
  return windows() ? join(home(), "AppData", "Roaming", "herdr", "plugins.json") : join(home(), ".config", "herdr", "plugins.json");
}

// Only what Ugg needs from TOML: the [[keys.command]] tables and their string values.
export function keyCommands(toml) {
  const out = [];
  let cur = null;
  for (const raw of (toml ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      cur = line === "[[keys.command]]" ? {} : null;
      if (cur) out.push(cur);
      continue;
    }
    const m = cur && line.match(/^([A-Za-z_]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')/);
    if (m) cur[m[1]] = m[2] !== undefined ? m[2].replace(/\\(.)/g, "$1") : m[3];
  }
  return out.filter((c) => c.key && c.command);
}

// "ctrl+alt+w" -> "ctrl-alt-w"
export const appKey = (k) => k.toLowerCase().split("+").map((s) => s.trim()).join("-");
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// What one key does in the app, resolved from the TUI's plugins.json now.
function actionSpec(cmd, plugins) {
  const plugin = plugins.find((p) => cmd.command.startsWith(p.plugin_id + "."));
  if (!plugin) return null;
  const actionId = cmd.command.slice(plugin.plugin_id.length + 1);
  const action = (plugin.actions ?? []).find((a) => a.id === actionId);
  if (!action) return null;
  const root = (plugin.plugin_root ?? "").replace(/^\\\\\?\\/, "");
  const spec = { id: cmd.command, title: cmd.description || action.title, root, argv: action.command };
  // An "open" action whose plugin has a popup pane: the app has no plugin popups,
  // so the pane runs in a new tab instead; "popup" mode becomes "tab" mode (closes the tab on quit).
  const os = windows() ? "windows" : null;
  const pane = (plugin.panes ?? []).find((p) => p.placement === "popup" && (!os || (p.platforms ?? []).includes(os)));
  if (actionId.startsWith("open") && pane) {
    const argv = [...pane.command];
    if (argv[argv.length - 1] === "popup") argv[argv.length - 1] = "tab";
    spec.tab = { name: pane.title || plugin.name, argv };
  }
  return spec;
}

function actMain(spec) {
  return `// Generated by Ugg sync from the herdr TUI key ${JSON.stringify(spec.id)}. Edits are overwritten.
import { View, div } from "gpui-kit";
// mod.open overlays get no props().overlay; opening the mod again is what closes them.
import { props, closeOverlay, checking, theme, run } from "herdr";
import { runAction } from "./act.js";

const SPEC = ${JSON.stringify(spec, null, 2)};

export default class UggAct extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async () => {
      try { await runAction(SPEC); } finally { const ov = props()?.overlay; ov ? closeOverlay(ov) : run("mod.open", { name: ${JSON.stringify(spec.mod)} }); }
    });
  }

  render() {
    const t = theme();
    return div().size_full().px(12).py(10).bg(t.popover).text_color(t.muted).text_size(12.5).child("🪨 " + SPEC.title + "…");
  }
}
`;
}

async function syncKeys(changed) {
  const mods = join(appHome(), "mods");
  const cmds = keyCommands(await readTextFile(tuiConfigPath())).filter((c) => (c.type ?? "plugin_action") === "plugin_action");
  let plugins = [];
  try { plugins = JSON.parse((await readTextFile(tuiPluginsPath())) ?? "[]"); } catch {}
  const act = await readTextFile(join(mods, "ugg", "act.js"));
  const wanted = {};
  for (const c of cmds) {
    const spec = actionSpec(c, plugins);
    if (!spec) continue;
    const name = "ugg-act-" + slug(c.command);
    spec.mod = name; // mod.open overlays are named after their mod
    await ensureDir(join(mods, name));
    await put(join(mods, name, "act.js"), act, changed);
    await put(join(mods, name, "main.js"), actMain(spec), changed);
    await put(join(mods, name, "mod.json"), JSON.stringify({ place: "none", title: spec.title, overlay: { kind: "popup", at: "top", offset: 40, width: 360, height: 40 } }) + "\n", changed);
    wanted[appKey(c.key)] = "mod.open:" + name;
  }
  const path = join(appHome(), "keys.json");
  const text = await readTextFile(path);
  const keys = JSON.parse(text ?? "{}");
  const global = (keys.global ??= {});
  const skipped = [];
  for (const [k, v] of Object.entries(global)) if (typeof v === "string" && v.startsWith(MANAGED) && wanted[k] !== v) delete global[k];
  for (const [k, v] of Object.entries(wanted)) {
    if (global[k] === undefined || (typeof global[k] === "string" && global[k].startsWith(MANAGED))) global[k] = v;
    else skipped.push(k);
  }
  const next = JSON.stringify(keys, null, 2) + "\n";
  if (next !== text) await put(path, next, changed);
  return skipped;
}

// ---- all of it --------------------------------------------------------------

// No shared "already running" promise: closing a mod copy cancels its tasks, and a
// cancelled promise never settles. Two runs at once are harmless (writes are idempotent).
export async function uggSync(onStep = () => {}) {
  const mods = join(appHome(), "mods");
  const changed = [];
  const problems = [];
  const step = async (what, fn) => { onStep(what); try { await fn(); } catch (e) { problems.push(`${what}: ${e?.message ?? e}`); } };

  await step("menu", async () => {
    await ensureDir(join(mods, "ugg-menu"));
    await put(join(mods, "ugg-menu", "main.js"), menuClone(await readTextFile(join(mods, "menu", "main.js"))), changed);
    await put(join(mods, "ugg-menu", "mod.json"), (await readTextFile(join(mods, "menu", "mod.json"))) ?? '{ "place": "none" }\n', changed);
  });
  await step("spaces", async () => {
    await ensureDir(join(mods, "ugg-spaces"));
    await put(join(mods, "ugg-spaces", "ugg-sync.js"), await readTextFile(join(mods, "ugg", "sync.js")), changed);
    // Mods can't import outside their folder: the group files go along as copies, before main.js needs them.
    const core = await readTextFile(join(mods, "ugg", "groups-core.js"));
    await put(join(mods, "ugg-spaces", "groups.js"), await readTextFile(join(mods, "ugg", "groups.js")), changed);
    await put(join(mods, "ugg-spaces", "groups-core.js"), core, changed);
    await put(join(mods, "ugg-group-name", "groups-core.js"), core, changed);
    await put(join(mods, "ugg-spaces", "main.js"), spacesClone(await readTextFile(join(mods, "spaces", "main.js"))), changed);
    await put(join(mods, "ugg-spaces", "mod.json"), (await readTextFile(join(mods, "spaces", "mod.json"))) ?? '{ "place": "none" }\n', changed);
  });
  let fresh = false;
  await step("layout", async () => {
    const path = join(appHome(), "layouts", "ugg.json");
    fresh = (await readTextFile(path)) === null;
    await put(path, layoutClone(await readTextFile(join(appHome(), "layouts", "main.json"))), changed);
  });
  let skipped = [];
  await step("keys", async () => { skipped = await syncKeys(changed); });

  if (fresh && !problems.some((p) => p.startsWith("layout")) && shared("layout") !== "ugg") run("layout.switch", { name: "ugg" });
  if (problems.length || skipped.length)
    notify({ title: "Ugg sync: rock in the path", level: "warning",
             body: [...problems, ...(skipped.length ? [`keys already taken, left alone: ${skipped.join(", ")}`] : [])].join("\n") });
  else if (changed.length) console.log(`ugg sync: ${changed.join(", ")}`);
  return { changed, problems, skipped };
}
