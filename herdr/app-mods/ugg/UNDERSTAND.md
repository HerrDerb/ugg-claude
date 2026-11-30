# Ugg mods: things to understand

## The problem
- [ ] Why cave wall showed "herdr unavailable" in the Herdr app (it asked the TUI server `herdr agent list`; the app runs terminals in herdr-core `hc`, the TUI server isn't running)
- [ ] Why the TUI keys (ctrl+alt+w/o/g) did nothing in the app (they live in the TUI's `config.toml` as `plugin_action`s; the app reads only `keys.json` and has no plugin system)
- [ ] Why we can't just edit Herdr's `menu` / `spaces` / `main` layout (shipped files are rewritten on every start; edits get moved to `*-edited`)

## The solution
- [ ] Cave wall app backend (`cavewall/app.py`): `herdr-app ls` (spaces, status) + `hc get` (foreground pid) + `~/.claude/sessions/<pid>.json` (session id) = the TUI's agent list
- [ ] Fallback when the pid has no session file: match by folder, but only if exactly one session sits there (never guess between two)
- [ ] `board.backend()`: `HC_TERMINAL_ID` set and no `HERDR_PANE_ID` means app; `CAVEWALL_BACKEND` overrides
- [ ] Tab mode: a `tab.new` argv runs inside a shell that stays open, so the board ends its own terminal (`hc kill $HC_TERMINAL_ID`) on quit, and the tab closes
- [ ] Worktree delete in app: close the space first, then `git worktree remove` (Windows won't delete a folder a shell sits in)
- [ ] Ugg sync (`mods/ugg/sync.js`): clones + patches `menu`→`ugg-menu`, `spaces`→`ugg-spaces`, `main`→`layouts/ugg.json`, and TUI keys → `keys.json` + `ugg-act-*` mods
- [ ] Why it runs "on startup": `ugg-spaces` calls `uggSync()` in `init`; always shown in the `ugg` layout
- [ ] Why the reload doesn't loop: files are only written when their text changed
- [ ] Why a patch anchor that is missing (or found twice) aborts that clone and toasts, instead of half-patching
- [ ] Reset to main (`mods/ugg-reset`): only on main checkouts (`git === "main"`), a dialog asks (warns about changed files, unpushed commits, a working agent), then closes; an invisible 2 px window runs `fetch`, `checkout -f <default>`, `reset --hard origin/<default>` and reports by toast

## Edge cases and gotchas found on the way
- [ ] Herdr ships CRLF files on Windows: patches normalize to LF first
- [ ] Layout `cloned_from` needs a `version`: we leave it out
- [ ] `mod.open` overlays have no `props().overlay`; opening the mod again closes it
- [ ] A module-level "already running" promise got stuck: closing a mod copy cancels its tasks, a cancelled promise never settles
- [ ] Windows PowerShell mangles `"` in native args: act.js sends `-EncodedCommand` (base64 UTF-16LE)
- [ ] `ctrl+alt` is AltGr on Windows: these three keys take AltGr+w/o/g from typing

## Impact
- [ ] `keys.json` is now "yours": new Herdr default shortcuts no longer arrive by themselves (backup: `keys.json.bak-ugg`)
- [ ] The sync only runs while the `ugg` layout is shown (ctrl-shift-l switches back to it); `ctrl-alt-shift-escape` resets to `main`
- [ ] Every Herdr update re-clones automatically; a changed anchor shows a "rock in the path" toast

## Space groups (collapsible)
- [ ] Why the logic is split: `groups-core.js` is plain JS (node tests it), `groups.js` draws it (needs `herdr` and `gpui-kit`)
- [ ] Why the patches only touch `grouped()`: rows come out of `ordered()` unchanged, and Ugg only decides where they are drawn. Herdr's drag code is not patched
- [ ] State in `shared("ugg.groups")`: `order`, `of` (space id -> group name), `folded`. It is shared, so `ugg-group-name` can write it
- [ ] Why the group files are copied into `ugg-spaces` and `ugg-group-name`: a mod can't import outside its folder
- [ ] Drag targets: a header joins that group, "No group" leaves it, "+ New group" opens the name box. Dropping on a row still only reorders
- [ ] Why a worktree goes with its main checkout (`owner()`, and `arrange()` uses the parent's group)
- [ ] `activeAt`: the index of the active space among the list's children, which drives scroll-into-view. A folded group points at its header
- [ ] Group disappears when empty: `tidy()` after every assign, `prune()` for closed spaces
- [ ] Why `prune()` waits until all `machines()` are `ready`: a space that is still loading is not gone
- [ ] Why `prune()` returns the same object when nothing changed: a `setShared` makes every mod render again, so a needless one would loop
- [ ] Rail mode (narrow sidebar): small letter+chevron headers that fold on click, no drag zones (compact rows can't be dragged)
- [ ] `shared.json` is not reread while the app runs: groups can only be changed from inside the app
