// Run a herdr TUI plugin action from the Herdr app. Copied into every ugg-act-* mod by Ugg sync.
//
// The TUI starts an action in its plugin folder and hands it HERDR_PLUGIN_CONTEXT_JSON (the
// focused pane's folder). exec() takes no environment, so a small shell sets it first.
// An "open" action with a popup pane (cave wall) runs in a new tab instead: the app has no
// plugin popups, and the program ends its own terminal on quit so the tab closes again.

import { exec, focused, home, notify, run } from "herdr";

const windows = () => /^[A-Za-z]:[\\/]/.test(home());
const psQuote = (s) => "'" + String(s).replace(/'/g, "''") + "'";

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Base64 of UTF-16LE, what powershell -EncodedCommand reads.
export function utf16Base64(text) {
  const bytes = [];
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); bytes.push(c & 255, c >> 8); }
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b, c] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += B64[n >> 18] + B64[(n >> 12) & 63] + (b === undefined ? "=" : B64[(n >> 6) & 63]) + (c === undefined ? "=" : B64[n & 63]);
  }
  return out;
}

export function contextJson() {
  const f = focused() ?? {};
  return JSON.stringify({ source: "herdr-app", workspace_id: f.space, focused_pane_id: f.pane, focused_pane_cwd: f.cwd });
}

export function shellLine(argv, env) {
  if (windows()) {
    const sets = Object.entries(env).map(([k, v]) => `$env:${k}=${psQuote(v)}`).join("; ");
    // -EncodedCommand: the JSON's double quotes would not survive Windows argument quoting.
    return ["powershell", ["-NoProfile", "-NonInteractive", "-EncodedCommand",
      utf16Base64(`${sets}; & ${argv.map(psQuote).join(" ")}; exit $LASTEXITCODE`)]];
  }
  return ["env", [...Object.entries(env).map(([k, v]) => `${k}=${v}`), ...argv]];
}

export async function runAction(spec) {
  if (spec.tab) {
    run("tab.new", { name: spec.tab.name, folder: spec.root, argv: spec.tab.argv });
    return;
  }
  const [cmd, args] = shellLine(spec.argv, { HERDR_PLUGIN_CONTEXT_JSON: contextJson() });
  try {
    const r = await exec(cmd, args, { cwd: spec.root, timeout: 60000 });
    if (r.code !== 0)
      notify({ title: spec.title, level: "error", body: (r.stderr || r.stdout || `exit ${r.code}`).trim().slice(0, 400) });
  } catch (e) {
    notify({ title: spec.title, level: "error", body: String(e?.message ?? e) });
  }
}
