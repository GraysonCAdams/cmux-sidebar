# cmux-sidebar (Grayson's fork)

This fork of [312-dev/cmux-sidebar-template](https://github.com/312-dev/cmux-sidebar-template) is Grayson's own sidebar. It keeps the replica and changes a few things, each marked "Personal" in `sidebar.js`:

- `SETTINGS` match his `cmux.json`: compact agent status, trailing badge and spinner, every detail line off.
- A clear gap (`M.railGlyphGap`, 6pt) between the color rail and the status glyph. The glyph slot is always reserved, so titles line up.
- A spinner before the title while an agent works, and a bell after the title while it waits on input, with an amber wash on that row. Idle and finished rows draw no glyph; unseen output is a faint hollow dot. The spinner is the `progress.indicator` symbol turned on each data tick (about once a second), because a sidebar has no timers.
- The unread count badge stays at the trailing edge in compact mode, where the built-in hides it.
- A click on a group header collapses or expands it, like the chevron. The hover `+` starts a new Codex chat (Claude with `CLAUDE_GROUP_CHAT_AGENT=claude`) in a workspace at the end of that group (`claude-group-chat` in Grayson's dotfiles).
- A plain click on a row marks it read and hides its `summary` line until the hooks write a different one. Cmd- and Shift-clicks leave both. The click clears the stored note through `cmux-sidebar-dismiss` (Grayson's dotfiles), run in a hidden workspace the sidebar leaves out of its rows, so the summary stays gone when the file reloads.
- The chat titled `orchestrator` is a card of its own above the groups: teal rail and wash, a larger hexagon, its status at the trailing edge. Managed chats with the `orchestrated=1` note use the same teal hexagon, while their rails keep the project color. Hover over the row to read the `assignment` note, up to three sentences about the assigned tasks. The note stays out of the detail lines. The number beside the title matches Needs review, excluding deprioritized items and counting each remaining feature, unassigned request or worker question once. It reads the workspace description `Outstanding: N`, hides at zero and stays independent of read status. It is left out of the drag list and has no menu, so it cannot be dragged, reordered, regrouped or unpinned from the sidebar; a click selects it (never multi-selects it).
- The `summary` and `last` notes under the title, drawn like the built-in's status pills and starting under the title text (after the pin and agent glyph). The hooks write them with `cmux-sidebar-note` (Grayson's dotfiles) into the workspace's progress label, since a custom sidebar can't read `cmux set-status`; `last` falls back to the last prompt time.
- A band above the rows. First Claude and Codex usage as two meter rows with the same columns: the brand glyph (Claude's asterisk, Codex's hexagon), the name, a thin bar filled to the weekly percent, and the percent. Claude's comes from claude-swap's files for the account Claude Code is signed in as (its short label is the row's tooltip), with a tick on the bar at the combined 7-day usage of all enabled accounts; Codex's comes from the newest `rate_limits` reading in its session logs (`~/.codex/sessions`). A dim line under each name holds the rest: for Claude, `all 69%`, a 5-hour pie (`○◔◑◕●`) while any account is using a 5-hour window, the soonest weekly reset with the combined points it frees (`+33% Dec 19`), and the burn-rate arrow (`→`, `↗`, `↑`) with the date the weekly room would run out at that rate if no reset came; for Codex, its 5-hour pie, the weekly reset (`+26% Dec 25`), and the same burn-rate arrow (last 3 hours) with the date its weekly room runs out at the week's average pace since the window opened (seeded from Codex's own session logs, so it shows at once). Only numbers in trouble turn red: Claude's percent, `all` and tick when no other account has room to switch to, the arrow and date when the room would run out even with the resets, Codex's percent and bar from 90% or once it reports a limit reached, and its arrow and date when the room would run out before the weekly reset. A balance marker ends a detail line: `→ Claude` on Codex's while Codex is forecast to run out and Claude is not (new work goes to Claude), `→ Codex` on Claude's in the reverse case, and a red `throttle` on both when both are forecast to run out; agents read the same verdict with `usage-balance`. Then sandbroker: one line per vault with an unlock gate (a vault without one, such as Dev, never changes and gets no line), a lock glyph, and for an unlocked vault the time it relocks (amber under 60 minutes, red under 15). Tapping a gated vault opens a workspace running `sudo sandbroker unlock` or `lock`.

![Built-in sidebar on the left, this fork on the right](screenshots/grayson-side-by-side.png)

The screenshot overlays mock agent state on test workspaces to show the bell, wash, dot and times, and it predates the one-line-per-vault band (it shows `Dev` and `Prod 5:44 PM` on one line).

Agent status, the spinner, the bell and the wash come from `agents[]` in cmux's sidebar data, which cmux fills from its Claude Code hook events. Grayson's hooks forward those events for his dtach chats too.

### Install

The account and sandbroker state can't reach a custom sidebar through cmux's data, so the installed file is generated: `cmux-sidebar-build` (Grayson's dotfiles, `scripts/.local/bin`) copies `sidebar.js` to `~/.config/cmux/sidebars/grayson.js` with the `@widget-state` line filled in, and cmux hot-reloads it. The launchd agent `com.grayson.cmux-sidebar-build` reruns it every 60 seconds and when `sidebar.js` is saved. Run from the repo directly, the band is hidden.

Select it from the sidebar toggle button's right-click menu, or with `cmux sidebar select grayson`.

---

# cmux-sidebar-template

A custom sidebar for [cmux](https://github.com/manaflow-ai/cmux) that copies the built-in workspace sidebar as closely as the custom-sidebar runtime allows: same row heights, insets, color rail, selection, group headers, status glyphs and right-click menus. It is meant as a starting point. Fork it, change the parts you care about, and keep everything else looking like cmux.

![Built-in sidebar on the left, this replica on the right](screenshots/side-by-side.png)

The built-in sidebar is on the left and this replica on the right, both showing the same window with compact agent status turned on. Separate shots: [built-in](screenshots/builtin.png), [replica](screenshots/replica.png). All three are 2x Retina captures.

Tested with cmux 0.65.2 (build 113, tag `v0.65.2.2`). Custom sidebars are a beta feature; the runtime may change in later releases.

## Install

```sh
mkdir -p ~/.config/cmux/sidebars
cp sidebar.js ~/.config/cmux/sidebars/replica.js
cmux sidebar validate replica
```

cmux names a sidebar after its file, so this one is called `replica`. To use it, right-click the sidebar toggle button in the titlebar and pick it from the menu, or run `cmux sidebar select replica`. To go back, pick the built-in sidebar from the same menu.

You can also open it next to the built-in one as a pane with `cmux sidebar open replica`, which is handy for comparing the two.

## Settings

The built-in sidebar reads the `sidebar.*` keys in `~/.config/cmux/cmux.json`. A custom sidebar can't: its data has no settings in it. So the top of `sidebar.js` has a `SETTINGS` block that mirrors those keys by hand. The defaults are cmux's defaults; if your `cmux.json` changes one, change it here too.

| Key | cmux.json | Default | Effect |
|---|---|---|---|
| `colorScheme` | (system appearance) | `"dark"` | Picks the accent and wash colors that aren't semantic system colors. The sidebar's data doesn't say whether the window is light or dark. |
| `accentHex` | `app.accentColor` | `null` | Custom accent hex; `null` uses cmux blue. |
| `compactAgentStatus` | `sidebar.compactAgentStatus` | `false` | One status glyph before the title instead of the unread badge and spinner. |
| `compactStatusIcons` | `sidebar.compactStatusIcons` | `{}` | SF Symbol overrides per state, e.g. `{ needsInput: "bell.fill" }`. |
| `notificationBadgePosition` | `sidebar.notificationBadgePosition` | `"leading"` | `"leading"` or `"trailing"`. |
| `loadingSpinnerPosition` | `sidebar.loadingSpinnerPosition` | `"leading"` | `"leading"` or `"trailing"`. |
| `showAgentActivity` | `sidebar.showAgentActivity` | `true` | Spinner while a coding agent is working. |
| `notificationBadgeColorHex` | `sidebar.notificationBadgeColor` | `null` | Badge fill; `null` uses the accent. |
| `showWorkspaceDescription`, `showSSH`, `showProgress`, `showBranchDirectory`, `showPullRequests`, `showPorts` | `sidebar.show*` | `true` | Detail lines under the title. |
| `iMessageMode` | `sidebar.iMessageMode` | `false` | Latest conversation message under the title. |
| `workspaceTodo` | workspace todo beta | `false` | Adds the Status submenu to the row menu. |

The metrics (`M`) and colors (`C`) below the settings carry a comment naming where each number comes from in the cmux source.

## What matches and what can't

| Built-in feature | Status | Notes |
|---|---|---|
| Group header: chevron, folder icon (group color or icon), name, collapse, click selects the anchor, hover "+" for a new workspace, pin glyph | Replicated | |
| Anchor workspace drawn as the header; members indented 12pt | Replicated | |
| Color rail (3pt, brightened workspace color) | Replicated | |
| Solid accent selection with white text | Replicated | Light or dark comes from `colorScheme`. |
| Multi-select with Cmd-click and Shift-click, bulk menu labels | Replicated | |
| Unread badge, leading or trailing | Replicated | |
| Pin glyph; pinned groups and workspaces float to the top | Replicated | |
| Close button on hover | Replicated | |
| Inline rename (double-click or menu), group rename | Replicated | |
| Row menu: Pin, New Empty Group, New Group from Workspace, Move to Group, Remove from Group, Rename, Edit/Clear Description, Reconnect/Disconnect, Workspace Color + Clear, Move Up/Down/Top, Close, a Close… submenu (Others / Below / Above), Mark Read/Unread, Clear Latest Notification, Copy Workspace ID, Show in Finder | Replicated | Clear Latest Notification clears all of that workspace's notifications; the socket has no per-notification verb. A close that takes two or more workspaces asks first in a bar at the top of the list (a sidebar has no dialog). |
| Compact agent status glyph, icon overrides, group roll-up | Partial | The error and waiting states aren't in the sidebar's data, and the pulse animation can't be drawn. |
| Agent spinner | Partial | The native spinner, not cmux's spoke style. |
| Drag to reorder, within and between groups; a header drags its whole group | Partial | The drop indicator is the runtime's lift animation rather than cmux's accent line. |
| Description, branch and directory, pull requests, ports, remote, progress | Partial | No markdown or link underlines; progress uses the native bar. |
| Group header menu | Partial | Edit Group Config, Open Docs and Delete Group are missing; mark read runs per workspace. The built-in Delete Group confirms and then closes the group's workspaces; a sidebar has no confirmation dialog, and `workspace.group.delete` only closes workspaces when given a JSON boolean, which a sidebar can't send. |
| Settings-driven variants | Partial | Mirrored by hand in `SETTINGS`, see above. |
| Status pills from `cmux set-status` | Not possible | Not in the sidebar's data. |
| Notification preview line, muted state, media icons, shortcut hint pills, manual status glyph and its popover, checklist | Not possible | Not in the sidebar's data. |
| Mute Workspace, Choose Custom Color, Move to Window, Copy Workspace Link, Remove Custom Name, Notifications submenu | Not possible | No socket verb for them, no window list, no stable link ID, or no custom-title flag in the data. |
| Disabled menu items, checkmarks in the color palette, shortcuts shown in menus | Not possible | Runtime menu items have no disabled, checked or shortcut state. Items the built-in would show disabled are left out. |

## Forking it

Click "Use this template" (or fork), then:

1. Clone your copy and copy or symlink the file into place:
   ```sh
   ln -s "$PWD/sidebar.js" ~/.config/cmux/sidebars/my-sidebar.js
   ```
2. Set `SETTINGS` to match your `cmux.json`.
3. Change what you want. The file is laid out top to bottom as settings, metrics, colors, optimistic state, status logic, drag and drop, small builders, the workspace row, the group header, and the root view. Most visual changes are a constant in `M` or `C`, or a few lines in `workspaceRow`.
4. Run `cmux sidebar validate my-sidebar` after each change; it runs the file and reports the first error with a line number. cmux hot-reloads a sidebar when its file changes; through a symlink, run `cmux sidebar reload` if a save doesn't show up.

A few things about the runtime that cost time to find out:

- A node's padding is applied inside its own frame and background. To space a framed glyph or a filled badge from its neighbor, use a separate `Gap()` view, not padding.
- There is no conditional view. `If(cond, build)` in this file is a keyed `ForEach` over zero or one item, and it works inside menus too.
- `cmux(method, params)` sends every param as a string. cmux turns integer-looking strings into numbers and JSON array strings into arrays, and most verbs accept `"true"`/`"false"`, but a verb that insists on a JSON boolean can't be reached with one.
- The custom-sidebar docs list `workspace.group.action` for group pin, unpin, ungroup and delete. On the desktop app in 0.65.2 that method doesn't exist (it is a mobile-only verb); use `workspace.group.pin`, `.unpin`, `.ungroup` and `.delete`.
- `.font()` takes a size or a text-style name (`body`, `caption`, ...). It does not take a font family.
- The data refreshes about once a second. The file keeps local overrides for select, close, reorder, rename and collapse so clicks feel instant, and each override clears itself once the data agrees.

The runtime's own reference is `docs/custom-sidebars.md` in the cmux repo.

## License

GPL-3.0-or-later, because `sidebar.js` is a derivative of cmux. See [LICENSE](LICENSE) and [NOTICE](NOTICE) for what it was derived from.
