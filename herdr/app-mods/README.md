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
| `ugg-prs`, `ugg-prs-toggle` | Pull request dashboard: every PR githoot knows, grouped by bar, plus your open PRs with no reviewer (gh) |
| `ugg-argocd`, `ugg-argocd-toggle` | Argo CD dashboard: sync and health of every app from `argocd_app_info`, read through Grafana. Filter defaults to errors, syncing, progressing |

Not here on purpose: `ugg-spaces`, `ugg-menu`, `ugg-act-*` and `layouts/ugg.json`. The sync
carves them fresh each start.

## Dashboards

Each toggle shows its dashboard over the tabs strip when the layout has a `work-stack` holding
it (child `prs` or `argocd`). In any other layout the toggle opens the dashboard as a window and
closes it again. Both sit in the palette; keys are yours to pick, e.g. in `keys.json`:

```json
"ctrl-shift-r": "mod.open:ugg-prs-toggle",
"ctrl-shift-d": "mod.open:ugg-argocd-toggle"
```

Pull requests need:
- githoot running with `localApi=on` in `~/.githoot/config.txt`
- `gh auth login` for the "mine, no reviewer" list

Argo CD needs two local files, never in a mod folder:
- `~/.config/ugg/grafana-token`: a Grafana service account token (Viewer)
- `~/.config/ugg/argocd.json`:

```json
{
  "grafana": "https://grafana.example.com",
  "datasource": "<uid of the Prometheus that scrapes Argo CD>",
  "clusters": { "kubernetes.default.svc": "ops", "-dev-": "dev" }
}
```

`clusters` maps a part of an app's destination server to a short name; it's optional.

Tests: `node --test herdr/app-mods/ugg/groups-core.test.js herdr/app-mods/ugg-prs/prs-core.test.js herdr/app-mods/ugg-argocd/argocd-core.test.js herdr/app-mods/ugg-prs-toggle/toggle-core.test.js`.
Learning checklist: `ugg/UNDERSTAND.md`.
