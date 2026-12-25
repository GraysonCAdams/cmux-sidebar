# The Needs attention pane (cmux-attention)

One pane in the cmux Dock, on the right, for every chat. Agents pin the answers to your questions
and the decisions they are waiting on, and show you their work (screenshots, recordings, audio,
PDFs, Markdown, Mermaid, HTML). A tap on an answer goes into the chat as your reply.

<img src="../pictures/dock.png" width="460" alt="The pane: a decision with two answers to tap, and an answered question from another chat">

## Install

```sh
cmux-sidebar install --dock     # from this repo's clone: skill/scripts/cmux-sidebar install --dock
```

It needs Node 22.18 or later, which runs the TypeScript as it is, and fetches four packages (and
what they need) from npm. It links `~/.local/bin/cmux-attention` here, gives Claude Code the tools (a user MCP server) and
adds four hooks to `~/.claude/settings.json`. Chats started after that have the pane. `cmux-sidebar
update` keeps it current, `doctor` says what is missing, and `uninstall` takes it out and leaves the
pins in `~/.local/state/cmux-attention`.

Claude Code asks before it uses a new tool. To allow all of the pane's at once, add
`"mcp__cmux-attention"` to `permissions.allow` in `~/.claude/settings.json`.

It replaces the plugins [claude-pinned-answers](https://github.com/312-dev/claude-pinned-answers) and
[show-your-work](https://github.com/iamumeransari/claude-show-your-work), and has the same tools.
With both, a chat does everything twice; `install` prints the command that removes the plugin.

The pane needs cmux's own browser, which is on unless somebody turned it off (`cmux browser status`).
The tools work for Codex too, but `install` does not set that up: it takes a `cmux-attention mcp`
server and four hooks, `cmux-attention hook <event> --agent codex`, in Codex's own settings.

## How it works

```
Claude Code ─┐ stdio MCP: cmux-attention mcp ─┐
Codex ───────┘ hooks: cmux-attention hook ... ─┴─ HTTP ─> viewer (127.0.0.1:47380) ─> ~/.local/state/cmux-attention/
                                                              │
                                     cmux Dock browser tab <──┘ (web pane, live over server-sent events)
```

- **One stdio MCP server per chat** (`cmux-attention mcp`), started by the agent. It keeps no
  state: each call goes to the viewer, with who is calling. Codex names its session in each
  call's `_meta`; Claude Code in `CLAUDE_CODE_SESSION_ID`, overridden by what the hooks bound to
  the agent's pid (a `/clear` starts a new session in the same process).
- **One viewer per machine** (`cmux-attention serve`), on a fixed loopback port. Binding the
  port is the lock: a second viewer exits. The first MCP call or hook starts it.
- **State on disk**: one JSON file per chat in `~/.local/state/cmux-attention/chats/`, keyed
  `agent:session`, plus copies of every shown file in `media/` (APFS clones, so free), so pins
  and shown work survive restarts and a later `rm` in `/tmp`. Chats with nothing open are
  pruned after 14 days.
- **Which row**: the viewer finds a chat's cmux workspace from the agent process:
  `CMUX_WORKSPACE_ID` in its environment, or for a chat under dtach the `dtach -a` client
  attached to its socket. The chat's tab in the pane is named after the workspace.
- **Access to cmux**: by default cmux answers only programs in its own terminals. The viewer has
  left them, so it uses the token cmux gives each terminal for that (`CMUX_SOCKET_CAPABILITY`),
  inherited from the chat that starts it. A viewer started outside cmux is replaced by the first
  chat that has the token. No cmux setting has to change.
- **Links** clicked in the pane open in your own browser, never as another Dock tab: the page
  sends the address to the viewer, which runs `open`. Web addresses only.
- **The sidebar row**: a chat's open decision count and highlight go to its row through
  `cmux-sidebar note`, which draws them as an orange badge and wash.
- **Hooks** count the turn: SessionStart binds the
  chat, UserPromptSubmit starts a turn and returns the open-items note, PostToolUse is a step,
  Stop ends the turn.

## The pane

- **Shared** (default): one tab in the cmux Dock for every chat. Inside it, a tab per chat
  (named after its workspace, `CC` or `CX` for the agent, the open decision count in orange, a
  blue dot for something new) and an **All** tab, selected by default, that merges every chat's
  items with a chip naming the chat.
- In shared view each card names its chat (agent glyph and title); a tap on that chip, or on a
  shown card's head, switches cmux to the chat's own tab (its workspace if no tab shows it).
- The viewer hides the Dock when the view empties (the last pin or shown card cleared) while the
  Dock is open on the pane's tab, and shows it again when you move to a chat with items or an
  item arrives in an empty view. Opening or closing the Dock by hand holds until the next change.
  Switching modes, or selecting a workspace with no known chat, never closes it. A workspace is
  matched to its chat by the record, or else by the dtach socket its terminal attaches to, so a
  chat shown in both a group's header and its row is found from either.
- **Per chat**: the same single Dock tab shows only the chat whose workspace is selected in cmux,
  and follows you as you switch. The viewer keeps one pane tab and closes
  any extra: WebKit allows 6 connections to a host and each tab holds one for its live updates,
  so extra tabs would leave the pane unable to load or send.
- Switch with the Shared / Per chat control at the top of the pane, `cmux-attention mode
  per-chat`, `CMUX_ATTENTION_MODE`, or `"mode"` in `~/.config/cmux-attention/config.json`.
  Switching changes what that one tab shows. `"autoOpen": false` (or `CMUX_ATTENTION_AUTOOPEN=0`) stops the
  pane opening by itself.
- cmux 0.65's Dock belongs to the window, not the workspace, so in either mode the Dock tabs stay
  put as you switch chats. In shared mode a pane filtered to one chat's tab follows you: the
  viewer polls cmux's selected workspace once a second while a pane is open and moves the tab
  to that workspace's chat. On All it stays on All.

What it shows:

- **Decisions** then **Answers**, each a card with its label exactly as you type it
  (`` `2 ``, `#A1`; click it to copy), topic, time, the question, the markdown body and an
  optional image. Ack clears it. An answer still the latest reply in the chat says "in chat".
  The oldest decision behind later output starts open.
- **Read in the chat.** An answer you have already read in its chat leaves the pane and does
  not open it, once the turn that pinned it has ended: every 2 s, while cmux is the front app and a chat with unread answers is the
  selected tab, the viewer reads that tab's visible screen (wherever it is scrolled to) and
  marks an answer read when a message there restates it (`isOnScreen` in `src/board.ts`: at
  least 6 shared meaning words, a quarter of the message's own). It stays open for the agent,
  which still gets it in the note beside each prompt. What marks the chat orange in the
  sidebar, a decision or a highlighted item, stays in the pane even while you look at the chat.
- **Reply as** on a card brings its chat's tab to the front and types `<ref> ` (`#A63 `) into
  the chat's message box without sending, for you to finish (`cmux send` without Enter). If the chat cannot take it, the ref is copied instead.
- **Accidental clicks.** A mouse click less than 0.3 s after the pointer reached an option may be a
  slip, so the row asks "Did you mean to pick ...?" and sends nothing until "Yes, send it"
  (`web/clicks.js`). How each option was clicked is kept in `clicks.jsonl` in the state folder,
  on this machine only.
- **Options.** A decision's answers are rows under its body: the key, the label in bold, a
  line of detail and a "recommended" tag. A tap types `<ref> <key>` (`` `4 a ``) into the chat
  and sends it, as if you had typed it; the "other..." field sends `<ref> <your text>`. A toast
  says what was sent; the card leaves the pane at the tap and the pin is removed once the reply is delivered; a refused send puts the card back. Ack, Clear and Clear all also act at the tap and undo on failure. It goes through `cmux send`,
  which refuses over a draft (a chat under dtach needs a `chat-say NAME TEXT` command of your own). A chat that has ended leaves the pane with its cards within a few seconds (they come back if it is resumed). Pins
  without `options` have them read from the body: `(a) ...`, `- **A:** ...`,
  `**(a) Yes.** ...`, `A (recommended): ...`.
- Shown work from every running chat in one workspace (a Codex chat and its Claude tag-ins) counts as one
  set: a file whose exact bytes were shown there in the last day is recorded but not shown again,
  and a new version (same file name or title, other bytes) replaces the open card it revises.
  A revision of a card already cleared still shows once, as a new card.
- A picture pinned in an answer or decision leaves **Shown**: an open shown card in the same
  workspace whose image or before image is the same bytes is cleared at the pin, so the
  picture is listed once, on the pin. A card shown after the pin with that image makes the pin
  show a link to it ("Image in #n below") instead, so it is not drawn twice; clearing the shown
  card brings the image back to the pin.
- **Highlighted**: a highlighted chat's card leads the list in the flag colour. A highlight made
  with a pin is that pin's card, and ends at your next message there or when the pin is acked, cleared or
  superseded; one made alone (`highlight_chat`) is a card with its text, its link, Go to chat and
  Dismiss.
- **Answers**: Ack on a card, or Clear all on the section (the answers the current tab lists,
  one ack per chat), takes them off the pane. Decisions have no Clear all: each waits on a choice.
- **Shown**: one card per piece of work, newest first, with every version under it. Clear on a
  card, or Clear all on the section (the work the current tab lists), takes it off the pane.
  The agent clears its own the same way, with `clear_items` and the card's `#n`, once the work is
  approved, shipped or replaced; the open ones are listed in the note beside each prompt and in
  every `clear_items` and `pin_item` result. The kept files stay, and a new version of that work brings the card back
  (`previous` and `versions`). Images at full resolution; click opens macOS Quick Look in front
  (through `native/quicklook.swift`, compiled to `<state>/bin/quicklook` on first use, since
  `qlmanage -p` from the background viewer shows no panel); Option-click zooms in the pane,
  toggling between fit and actual pixels (one image pixel per screen pixel, so 2x screenshots
  are sharp). Video
  and audio in the native player. A before/after image offers Updated, Original, Side by side
  and Slider; a before/after video plays side by side with the before following the after's
  play, pause and seeks. PDFs in the built-in viewer, Markdown with Mermaid diagrams, HTML live
  in a sandboxed frame at 1280 by 800 scaled to fit. Summary lines, "What changed" with
  clickable times, and checks that wait (a dot) until playback reaches their moment, then show
  pass or fail with expected and actual.

## Tool reference

Server name `cmux-attention`, so the tools are `mcp__cmux-attention__<name>`.

| Tool | Fields |
|---|---|
| `pin_item` | `kind` (`answer` or `decision`), `topic`, `question`, `body` (markdown), `options` (a decision's answers: `key`, `label`, `detail`, `recommended`), `image` (absolute PNG path), `supersedes` (labels), `url` and `url_label` (the page it is about, as a button), `highlight` (a few words) |
| `clear_items` | `ids` (pins: `` `2 ``, `A1`, `D2`, `#A1`; shown work: `#3` or `3`), `reason` (`acked` or `superseded`) |
| `highlight_chat` | `reason` (empty removes it), `body` (markdown: what happened, what to do), `url`, `url_label`. Lasts until your next message in that chat |
| `show_image` | `path`, `title`, `compare`, `label`, `compare_label`, `changes`, `summary`, `previous`, `versions`, `url`, `pr` |
| `show_video`, `show_audio` | as `show_image`, plus `checks`, `compare_checks`, `changes_title` |
| `show_document` | PDF, Markdown or Mermaid; fields as `show_image` |
| `show_html` | `.html`/`.htm`; files beside it load from its folder. Open in browser, at the top right of the frame, opens it in your browser |

An update redraws only the cards that changed. The card you are looking at stays where it is and
its page or clip keeps running while others come, go or grow around it; `N new above` says what
arrived out of sight. Left at the top with nobody in it, the pane shows what is new.

Labels count per chat: `` `1 ``, `` `2 ``... for decisions, A1, A2... for answers; shown work
is `#1`, `#2`.... Every prompt carries a note for the agent alone listing the open items and
their ages, with the order to clear what the message dealt with; a prompt naming `` `2 `` or
`#A1` also gets a note spelling out that item; a prompt naming none, sent while a card was open
in a visible pane (within 45 s), gets that card. The chat's row in the sidebar shows its
open decision count and the highlight once the chat has pinned something here.

## Privacy

Everything stays on this Mac. The viewer listens on 127.0.0.1 only and refuses any request
whose Host is not its own address (no DNS rebinding). Requests that change anything need the
token in `~/.local/state/cmux-attention/token` (mode 600) as an `X-CA-Token` header, which a web
page elsewhere cannot send without a preflight the viewer never answers. Shown files are copied
into the state folder and served only to the pane; HTML runs in a sandboxed frame without its
origin. No network calls, no telemetry; Markdown and Mermaid render from `node_modules`.

## Development

```sh
npm ci                            # the test tools too
npm test                          # unit tests
for t in links highlight dock hold focus; do node test/$t.e2e.ts; done   # the page, in WebKit
test/review.sh; test/say.sh       # with a stand-in chat; needs dtach, and say.sh a chat-say
node test/e2e.ts                  # real Claude and Codex runs, which cost usage (--no-codex)
node test/shoot.ts <url> <png>    # a 2x screenshot of the pane
```

Each uses a port and state folder of its own, so the real pane is never touched. The page tests need
Playwright's WebKit, the engine cmux's browser runs on (`npx playwright-core install webkit`).
`cmux-attention stop` after a change: the next chat to call it starts the new code.

`web/app.js` never moves a card that is already in the page (`place`): a frame taken out and put back
reloads, and a clip stops.

MIT, unlike the sidebar: see [LICENSE](LICENSE) and [NOTICE](NOTICE).
