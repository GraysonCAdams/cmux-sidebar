# cmux-sidebar (Grayson's fork)

<p>
<img src="pictures/sidebar.png" width="278" alt="The sidebar: three groups, a selected chat, one at work, one waiting on an answer and two dimmed ones">
<img src="pictures/picker.png" width="278" alt="The new-chat picker open under a group">
<img src="pictures/picker-filter.png" width="278" alt="The picker filtering chats by a typed word">
<img src="pictures/search.png" width="278" alt="The search listing open and closed chats of three groups">
</p>

The names in these pictures are made up. To use it on your Mac, see [Install on any Mac](#install-on-any-mac).

This fork of [312-dev/cmux-sidebar-template](https://github.com/312-dev/cmux-sidebar-template) is Grayson's own sidebar. It keeps the replica and changes a few things, each marked "Personal" in `sidebar.js`:

- `SETTINGS` match his `cmux.json`: compact agent status, trailing badge and spinner, every detail line off.
- A clear gap (`M.railGlyphGap`, 6pt) between the color rail and the status glyph. The glyph slot is always reserved, so titles line up.
- A working symbol before the title while an agent works, and a bell after the title while it waits on input, with an amber wash on that row. Idle and finished rows draw no glyph; unseen output is a faint hollow dot. The working symbol is `progress.indicator`, standing still: cmux animates every change of rotation, and one turning on each busy row took about 30% of its main thread.
- The unread count badge stays at the trailing edge in compact mode, where the built-in hides it.
- A click on a group header collapses or expands it, like the chevron. The hover `+` opens the new-chat picker, or starts a new chat at once in a group with no closed chats.
- The new-chat picker is a panel under the header: `New chat`, then the group's five newest closed chats with their age, and `N older` for the rest. The `+` turns into its close mark. A field in the header takes the keyboard: typing filters the group's closed and open chats, open ones marked `Open`, and the first match is lit. `Return`, or clicking away, picks the lit chat; with nothing typed either only closes the panel. A closed chat resumes at the end of the group and an open one is selected. `Escape`, the close mark, a click on another row and a drop close it. The chats come from the generator (see [Install on Grayson's Macs](#install-on-graysons-macs)) and both kinds start through its `groupChat` command: `claude-group-chat` in Grayson's dotfiles (a Codex chat, or Claude with `CLAUDE_GROUP_CHAT_AGENT=claude`), `cmux-sidebar chat` elsewhere. Without one the `+` makes a plain workspace in the group.
- A plain click on a row marks it read and hides its `summary` line until the hooks write a different one. Cmd- and Shift-clicks leave both. The click clears the stored note through `cmux-sidebar-dismiss` (Grayson's dotfiles) or `cmux-sidebar dismiss`, run in a hidden workspace the sidebar leaves out of its rows, so the summary stays gone when the file reloads.
- The chat titled `orchestrator` is a card of its own above the groups: teal rail and wash, a larger agent glyph, its status at the trailing edge. Managed chats with the `orchestrated=1` note use the same teal on their agent glyph, while their rails keep the project color. Its `assignment` note is the row's tooltip. The number beside the title matches Needs review, excluding deprioritized items and counting each remaining feature, unassigned request or worker question once. It reads the workspace description `Outstanding: N`, hides at zero and stays independent of read status. It is left out of the drag list and has no menu, so it cannot be dragged, reordered, regrouped or unpinned from the sidebar; a click selects it (never multi-selects it).
- A group's coordinator chat leads its group and has a teal wand (`wand.and.stars`) after its name, before the bell. The generator says which rows those are, so a new coordinator gets one with nothing to set.
- Rows due to be closed out (idle 2 h or more, not waiting on an answer or a decision, not a coordinator) are dimmed to 45%, one line high and last in their group, latest active first. The tooltip says `Last active Dec 21, 10:42 PM`.
- All and Active tabs above the rows. Active keeps chats at work, active in the last 10 minutes, or waiting on an answer or decision, drops groups with none, and always keeps the coordinator of a group it shows. `cmux-sidebar-filter` (Grayson's dotfiles) or `cmux-sidebar filter` saves the choice across reloads. The bar scrolls with the rows: the host puts the whole sidebar in one scroll view with nothing sticky.
- A search button beside those tabs. It opens a field over them that finds any chat, open or closed, in every group or none, whatever the tab shows. Each typed word has to be in the chat's name or its group's. Open chats come first among equal matches, marked `Open`; a chat not named after its group has the group after its name. Up to eight lines show, then `N more`. `Return`, or clicking away, picks the lit first match, and with nothing typed either only closes the field, as in the new-chat picker. `Escape`, the close mark and a click on a row close it too. Closed chats are the ones the generator lists, up to 20 a group with `cmux-sidebar`. The button scrolls with the bar.
- Tooltips on managed and dimmed rows, the Claude tile and the orchestrator card (`3 tasks outstanding`), drawn over cmux's other panels in macOS's tooltip style. cmux has none for a custom sidebar (the JS renderer ignores `.help`), so `cmux-sidebar-tips` ([`tips/main.swift`](tips/main.swift)) draws them. The hovered row holds the text unseen (`Tip` in `sidebar.js`), and that helper finds it through Accessibility once the pointer has rested 0.7 s. It asks cmux once per rest, then about 7 times a second while a tooltip shows. A click, a scroll, a key or leaving the row ends it. Without the helper there are no tooltips.
- The `summary` and `last` notes under the title, drawn like the built-in's status pills and starting under the title text (after the pin and agent glyph). The hooks write them with `cmux-sidebar-note` (Grayson's dotfiles) or `cmux-sidebar hook` into the workspace's progress label, since a custom sidebar can't read `cmux set-status`; `last` falls back to the last prompt time.
- A band above the rows. First three shaded tiles, each with the 6 pt corners of a row. The forecast tile says when Claude and Codex run out together with work balanced between them: both sides' weekly room as one bank, drained at both sides' pace over the last 24 hours. When that comes before the resets the tile is washed red (`Both run out Dec 22`, `Slow to 57% of today's pace to last`), with a bar filled to the pace that lasts, a red tick at its end for today's pace, and both rates under it (`can keep 2.1/h`, `today 3.8/h`); when it lasts, the tile is plain and the bar shows today's pace against the fastest that lasts. The Claude tile shows the 7-day percent over all the accounts that count (claude-swap still fetches their usage without error, so a cancelled account drops out once its paid period ends), a thin `Fable` bar for the Fable weekly cap averaged over them (an account at its overall weekly line counts as 100%, since the rest of its Fable cannot be used before the reset), the signed-in account's percent (red with `last with room` when no other account is below claude-swap's switch lines) and the next refill in green (`+99% at 7 PM`). The Codex tile shows its weekly percent from the newest `rate_limits` reading in its session logs (`~/.codex/sessions`), its reset, and when its room runs out at its 24-hour pace working alone, red when that comes before the reset. The tile that takes new work gets a faint wash in its brand color: the side that is not forecast to run out on its own, or the one that runs out later when both are; agents read the same verdict with `usage-balance`. Then sandbroker: one line per vault with an unlock gate (a vault without one, such as Dev, never changes and gets no line), a lock glyph, and for an unlocked vault the time it relocks (amber under 60 minutes, red under 15). Tapping a gated vault opens a workspace running `sudo sandbroker unlock` or `lock`.

Agent status, the working symbol, the bell and the wash come from `agents[]` in cmux's sidebar data, which cmux fills from its Claude Code hook events. Grayson's hooks forward those events for his dtach chats too.

### Scroll performance

The usage tiles and workspace rows share one scroll view. Each bar splits into ten equal sections and subdivides only a partial section. That keeps 1% precision with at most 19 fill rectangles per bar. Rows omit disabled slots, include gaps in glyph frames and keep a transparent background at rest so hover preserves the same SwiftUI layout.

Workspace rows only create the controls they display. The list key tracks the presence of a pin, agent glyph, coordinator wand, due state, bell, badge and assignment. A change in any of those flags rebuilds the affected row. Counts, titles and tooltip text update in place. Drag events resolve the list key back to the workspace ID before calling cmux.

To check a change, compare the same scroll in both directions with the same expanded groups and sidebar width. Count visible updates and gaps over 33 ms. Check title and note alignment, the close button on hover, unread badges and bar endpoints at the same width.

### Tests

`python3 -m unittest discover -s tests` checks the `cmux-sidebar` command against a stand-in cmux and a temporary home folder.

`node --test tests/` runs `sidebar.js` on the runtime prelude inside `/Applications/cmux.app` with the host stubbed, and checks what the new-chat picker and the search do for every way their field can end, and the picker for a reload and for drags across it. It also checks that live state redraws only what reads it, and that a close, collapse or selection cmux never confirms comes undone.

### Install on Grayson's Macs

The account and sandbroker state isn't in the data cmux gives a custom sidebar. `cmux-sidebar-build` (Grayson's dotfiles, `scripts/.local/bin`) works it out and hands it to `cmux-sidebar publish grayson`. The launchd agent `com.grayson.cmux-sidebar-build` runs that every 60 seconds and when `sidebar.js` is saved. Run from the repo directly, the band is hidden.

`publish` puts the state in the progress label of a group's header workspace, which the sidebar reads as live data, so a change redraws only what shows it. cmux builds the whole sidebar again when its file changes, which froze it for 833 ms in one measurement. So `publish` writes `~/.config/cmux/sidebars/grayson.js`, with the state in its `@widget-state` line, only when `sidebar.js` changed or when no header is free. A header that shows notes or a progress bar isn't used.

Select it from the sidebar toggle button's right-click menu, or with `cmux sidebar select grayson`.

### Install on any Mac

This needs cmux, git, Python 3.9 or later, and Node 22.18 or later for `--dock`. It needs none of the dotfiles:

```sh
git clone https://github.com/GraysonCAdams/cmux-sidebar.git
cd cmux-sidebar
skill/scripts/cmux-sidebar install --orchestrate --dock --tips
cmux sidebar select custom
```

Leave out what you do not want:

| Command | Adds |
|---|---|
| `install` | `sidebar.js` as `~/.config/cmux/sidebars/custom.js`, the skill in `~/.claude/skills`, the `cmux-sidebar` command in `~/.local/bin`, and a pre-push hook in this clone (see [The skill](#the-skill)) |
| `install --hooks` | Entries in `~/.claude/settings.json`, after a backup. Claude Code chats started inside cmux put themselves in a group and write the `summary`, `last` and agent icon of their row |
| `install --orchestrate` | A record of each chat, and a launchd agent, `com.cmux-sidebar.build`, that gives them to the installed sidebar every minute. This gives the wands, dimmed rows, tab counts, the Active tab and the closed chats in the picker, and lets a group have a coordinator |
| `install --tips` | Tooltips: compiles the helper to `~/.local/libexec/cmux-sidebar-tips` and runs it as a launchd agent, `com.cmux-sidebar.tips`. Needs Apple's developer tools (`xcode-select --install`), and macOS asks you to allow it in System Settings > Privacy & Security, under Device Control and Data Access (Accessibility on older versions), again after an update that changes it |
| `install --dock` | The [Needs attention pane](dock/README.md) in cmux's Dock, on the right: every chat's answers, decisions to tap and shown work in one place. Includes `--hooks` |

`cmux-sidebar update` pulls and installs again, `cmux-sidebar doctor` says what is set up, and `cmux-sidebar uninstall` takes back everything above. It leaves other settings and hooks alone, and keeps `~/.config/cmux-sidebar` and the groups' boards and logs.

Chats are grouped by git repo until `~/.config/cmux-sidebar/groups.json` gives other rules; `skill/groups.example.json` shows the shape. That file stays on the machine, so its names never reach this repo.

A group with `"coordinator": true` there has a coordinator: the chat titled with the group's name in lowercase and hyphens. The group's other chats report to it, and it keeps the group's board, settles who goes first when work collides, and closes finished chats. When you ask any of them for clearly different work, it opens a new chat for that in the same group with `cmux-sidebar start`. `cmux-sidebar ensure` starts a missing one, and so does the first report to it. The [skill](skill/SKILL.md) holds the rules and commands. Chats learn of their coordinator when they start, so restart those that were open before the install.

`"orchestrator": true` in the same file puts one chat above the groups. The coordinators report to it, and it hands out requests that cross groups, passes your word on to every coordinator and settles who gets something two groups share. It is titled `orchestrator` and is the teal card at the top of the sidebar. `ensure` starts it too.

cmux only answers programs started inside it, unless `cmux.json` sets `automation.socketControlMode` to `automation`, which lets any program of yours drive cmux. Orchestration works without that: the launchd agent then reads only the records that the chats' hooks keep, so a row renamed or moved by hand is picked up at the next prompt or reply in any chat.

Not included: the usage tiles, the vault lines and the outstanding count on the `orchestrator` card, which need Grayson's dotfiles. Only Claude Code chats are recorded, not Codex ones.

### The skill

[`skill/SKILL.md`](skill/SKILL.md) teaches Claude Code to work with cmux and this sidebar: find and name rows, message another chat, use groups and auto-grouping, write the lines under a title, report to a coordinator or be one, and change or publish the sidebar. Every machine links to its own clone, so an improvement made on one reaches the others with `cmux-sidebar update`. What is true on one machine only goes in its `~/.config/cmux-sidebar/local.md`, which the skill reads first.

This repo is public. `cmux-sidebar check` looks through unpublished changes, commit messages and file names for home paths, this machine's group names and any `private_words` in `groups.json`. It also stops on a commit whose author or committer email is not the one chosen for the clone, so choose one before the first commit:

```sh
git config --local user.email YOU@EXAMPLE.COM
```

`install` adds a pre-push hook that runs the same check on the commits being pushed, and blocks the push when it finds something or cannot run. It cannot read pictures, so it lists them and wants `CMUX_SIDEBAR_PICTURES_OK=1` on a push that has any. A pre-push hook that is already there is left alone, and `install` and `doctor` say so. `git push --no-verify` skips every hook, this one too.

---

# cmux-sidebar-template

A custom sidebar for [cmux](https://github.com/manaflow-ai/cmux) that copies the built-in workspace sidebar as closely as the custom-sidebar runtime allows: same row heights, insets, color rail, selection, group headers, status glyphs and right-click menus. It is meant as a starting point. Fork it, change the parts you care about, and keep everything else looking like cmux.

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
- A text field sends the same `submit` for Return and for losing focus, and cmux takes its focus before delivering any click in the sidebar, so a click arrives as `submit`, then `tap`. A submit handler that removes a view also removes the tap handler about to run. There are no timers to wait with and promise jobs run before the tap; a `WebAssembly.compile` promise settles after it.
- A text field gets the keyboard only when the click being handled created it, and its text can't be set after that.
- `.font()` takes a size or a text-style name (`body`, `caption`, ...). It does not take a font family.
- The data refreshes about once a second. The file keeps local overrides for select, close, reorder, rename and collapse so clicks feel instant, and each override clears itself once the data agrees.

The runtime's own reference is `docs/custom-sidebars.md` in the cmux repo.

## License

GPL-3.0-or-later, because `sidebar.js` is a derivative of cmux. See [LICENSE](LICENSE) and [NOTICE](NOTICE) for what it was derived from.
