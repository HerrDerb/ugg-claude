# Ugg mods for the Herdr app 🪨

Hand-carved mods for the Herdr desktop app. They live in `~/.config/herdr-app/mods/`.
Copy each folder there; Herdr adds its own `gpui-kit.d.ts` and `jsconfig.json`.

| Mod | Job |
| --- | --- |
| `ugg` | Source of truth. `sync.js` clones Herdr's `menu`, `spaces` and `main` layout into `ugg-menu`, `ugg-spaces` and `layouts/ugg.json`, patches them, and turns herdr TUI plugin keys into `ugg-act-*` mods. Runs on every start |
| `ugg` groups | `groups.js` + `groups-core.js`: collapsible space groups in `ugg-spaces`. Drag a space onto a group header, "No group" or "+ New group" |
| `ugg-group-name` | Name box for a new space group (gets `groups-core.js` from the sync) |
| `ugg-reset` | "Reset to main" on main-checkout spaces |
| `ugg-changes`, `ugg-changes-toggle` | Changes panel clone and its toggle |
| `ugg-palette` | Ugg entries in the command palette |

Not here on purpose: `ugg-spaces`, `ugg-menu`, `ugg-act-*` and `layouts/ugg.json`. The sync
carves them fresh each start.

Tests: `node --test herdr/app-mods/ugg/groups-core.test.js`. Learning checklist: `ugg/UNDERSTAND.md`.
