// The tools both agents see. Names, fields and wording follow the two Claude
// Code plugins this replaces, so rules written for them still read right:
// pin_item, clear_items, highlight_chat from claude-pinned-answers, and the
// show_* tools from show-your-work (MIT, Copyright (c) 2026 Umer Ansari; see
// NOTICE), with "inline in the terminal" now the cmux Dock pane.

const PANE = "the user's Needs attention pane in the cmux Dock (a web pane beside the chat; shared across chats with a tab per chat, or one per chat)"

const SCRATCH_NOTE = 'Save screenshots and recordings you make to show here in a temporary folder, such as $TMPDIR or /tmp, not in the project. Save them in the project only when the user asks to keep them, or when the project already has a folder for them, such as one for test screenshots. The pane keeps its own copy, so deleting the file later loses nothing.'

const PIN_DESCRIPTION = [
  `Pin an item in ${PANE}, where it stays until it is resolved.`,
  "Call it in the same reply for every answer to a question the user asked (kind 'answer'),",
  "and for every decision you are waiting on from them (kind 'decision': a yes/no, a choice, a go-ahead),",
  'including when that reply is the last message of your turn: the pane holds an answer back while it is',
  'still the latest message, and shows a decision once your turn ends.',
  'Pass it restated in full: a few sentences of markdown, self-contained, readable without the chat around it',
  '(for a decision: the options and your recommendation).',
  'For every decision, also pass `options`: each answer the user can pick, { key: "a", label, detail?, recommended? },',
  'keys a, b, c... matching the body; the pane draws them as rows, and a tap sends "<label> <key>" (e.g. "`4 a") into this chat as the user\'s reply.',
  'Skip it for chit-chat, confirmations and progress reports on a task.',
  'Each pin gets a label, `1, `2... (a backtick and a number) for decisions and A1, A2... for answers, which the user may',
  'reply by ("`2 yes", "#A1 thanks"); a prompt that names one carries a note saying which item it is.',
  'When this replaces an earlier pin (a correction, or the same question answered again),',
  'list the earlier labels in `supersedes` and they clear.',
  'When the item is about something with a web page (an email, a PR, a document, a site), pass `url` and a `url_label` such as "Open email": the card gets a button to it.',
  'To also highlight this chat in the sidebar, pass `highlight` with a few words saying why (see highlight_chat).',
  'Returns the labels of the items still open.',
].join(' ')

const CLEAR_DESCRIPTION = [
  'Clear pinned items by label (`2, A1) or id. When the user sends a message, first clear every open item that message dealt with',
  "(answered the decision, followed up on the answer, said it is done): reason 'acked'.",
  "Clear one that later work makes wrong or moot with reason 'superseded', and so too each answer gone stale:",
  "its subject finished, or several of the user's messages old with nothing since needing it.",
  'Each user message comes with a note listing the open items and their ages.',
  'A message of theirs about something else clears nothing: leave those items open, so the pane shows them.',
  'Shown work clears the same way, by its #n (e.g. "#3"): the whole card, every version, leaves the pane and the files stay on disk.',
  'Clear it once it is settled: the user approved or agreed on the mockup or graphic, it shipped, or other work replaced it',
  '(a new version of the same piece goes through `previous` on the show tool instead, which keeps one card).',
  'Keep what the user still has to look at or decide on.',
  'Returns the labels of the items still open and the shown work still in the pane.',
].join(' ')

const HIGHLIGHT_DESCRIPTION = [
  "Highlight this chat in the user's cmux sidebar: its row gets an orange wash and a line with your reason,",
  'so it stands out among their other chats. Use it when this chat needs them more than an ordinary pin says:',
  'something is blocked on them, broke, or is ready for them to try. `reason` is a few words ("build is ready to test").',
  'It also gets a card at the top of the Needs attention pane: always pass `body` (what happened and what they should do)',
  'and, when it is about a web page, `url`.',
  "It lasts until the user's next message in this chat; an empty reason removes it sooner.",
  'pin_item takes the same `highlight` when the highlight goes with a pin: that pin is then the card, and the highlight ends once the pin is read or cleared.',
].join(' ')

const LINK = {
  url: { type: 'string', description: 'The web page it is about (http or https); the card gets a button that opens it in their browser.' },
  url_label: { type: 'string', description: 'The button\'s words, e.g. "Open email" (default "Open link").' },
} as const

const CHECKS = {
  type: 'array',
  description: 'Checks actually run, each measured, never eyeballed: { name (one full sentence saying what was verified, with real values), ok, at? (seconds into the video when it resolved), step? (the plan step, or "Extras"), expected? and actual? (required when ok is false: concrete values) }',
  items: {
    type: 'object',
    properties: {
      name: { type: 'string' }, ok: { type: 'boolean' }, at: { type: 'number' }, url: { type: 'string' },
      step: { type: 'string' }, expected: { type: 'string' }, actual: { type: 'string' }, detail: { type: 'string' },
    },
    required: ['name', 'ok'],
  },
}

const SHOW_INPUT = {
  type: 'object',
  properties: {
    path: { type: 'string', description: 'Absolute path' },
    title: { type: 'string', description: 'Short caption' },
    pr: { type: 'string', description: 'PR URL or number' },
    url: { type: 'string', description: 'The page shown; adds Open page' },
    changes: {
      type: 'array',
      description: 'What changed: { title, detail?, at? (seconds), url? }, in clip order',
      items: { type: 'object', properties: { title: { type: 'string' }, detail: { type: 'string' }, at: { type: 'number' }, url: { type: 'string' } }, required: ['title'] },
    },
    summary: {
      type: 'array',
      description: 'QA in up to 3 lines: { label, ok, passed?, total? }',
      items: { type: 'object', properties: { label: { type: 'string' }, ok: { type: 'boolean' }, passed: { type: 'number' }, total: { type: 'number' } }, required: ['label', 'ok'] },
    },
    checks: CHECKS,
    compare: { type: 'string', description: 'Path to the before version' },
    compare_checks: { ...CHECKS, description: 'The same checks on the before side' },
    changes_title: { type: 'string', description: 'Heading for the changes list when not "What changed", e.g. "Video structure"' },
    previous: { type: 'string', description: '#id of the version this revises' },
    versions: { type: 'array', items: { type: 'object', properties: { path: { type: 'string' }, note: { type: 'string' } }, required: ['path'] }, description: 'Earlier unshown versions of this work, oldest first: { path, note }' },
    label: { type: 'string', description: 'Name for this side if the user asks (default "Updated")' },
    compare_label: { type: 'string', description: 'Name for the before side if the user asks (default "Original")' },
  },
  required: ['path'],
}

// A picture needs no timed checks or custom list heading.
const IMAGE_INPUT = {
  ...SHOW_INPUT,
  properties: Object.fromEntries(Object.entries(SHOW_INPUT.properties).filter(([k]) => !['checks', 'compare_checks', 'changes_title'].includes(k))),
}

export const TOOLS = [
  {
    name: 'pin_item',
    title: 'Pin item',
    description: PIN_DESCRIPTION,
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['answer', 'decision'], description: "'answer' to a question the user asked; 'decision' you are waiting on from them." },
        topic: { type: 'string', description: 'Two or three words naming the subject, e.g. "auth retries".' },
        question: { type: 'string', description: "The user's question, or the decision asked of them, in one line." },
        body: { type: 'string', description: 'The full answer, or the options and your recommendation; markdown, a few sentences, self-contained.' },
        image: { type: 'string', description: 'Optional absolute path to a PNG that goes with it (a chart, a screenshot); shown with the card.' },
        options: {
          type: 'array',
          description: 'For a decision: the answers the user can pick, 2 to 8, in the order the body gives them. A tap on one sends "<label> <key>" into this chat.',
          items: {
            type: 'object',
            properties: {
              key: { type: 'string', description: 'What the user types to pick it: a, b, c...' },
              label: { type: 'string', description: 'A few words naming the option.' },
              detail: { type: 'string', description: 'One sentence: what it means or costs.' },
              recommended: { type: 'boolean', description: 'True on the option you recommend.' },
            },
            required: ['key', 'label'],
          },
        },
        supersedes: { type: 'array', items: { type: 'string' }, description: 'Labels (or ids) of earlier pins this one replaces.' },
        ...LINK,
        highlight: { type: 'string', description: 'Optional: also highlight this chat in the sidebar; a few words saying why.' },
      },
      required: ['kind', 'topic', 'question', 'body'],
      additionalProperties: false,
    },
  },
  {
    name: 'clear_items',
    title: 'Clear pinned items and shown work',
    description: CLEAR_DESCRIPTION,
    inputSchema: {
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'string' } }, reason: { type: 'string', enum: ['acked', 'superseded'] } },
      required: ['ids'],
      additionalProperties: false,
    },
  },
  {
    name: 'highlight_chat',
    title: 'Highlight chat',
    description: HIGHLIGHT_DESCRIPTION,
    inputSchema: {
      type: 'object',
      properties: {
        reason: { type: 'string', description: 'A few words saying why the chat needs the user; empty removes the highlight.' },
        body: { type: 'string', description: 'What happened and what the user should do; markdown, one to three sentences, self-contained. Needed with every reason.' },
        ...LINK,
      },
      required: ['reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'show_image',
    title: 'Show image',
    description: `Shows an image file to the user in ${PANE}, at full resolution with zoom. Accepts PNG, JPEG, WebP, GIF, TIFF, HEIC, AVIF and SVG.\n\nUse it without being asked whenever you have made or changed something visual, before you say the work is done: screenshot a page or component with headless Playwright (at deviceScaleFactor 2), or show a design concept, chart, slide or generated image. Do this instead of asking the user to open a file or a localhost URL. Don't use it when nothing visual changed.\n\nWhen the image shows work you changed, also pass \`changes\` (what you changed, a few words each) and \`compare\` (an image of the same view from before the change), so the user can switch between Original, Updated, side by side and a slider. Pass \`summary\` only for checks you actually ran. When you show a new version of something you showed earlier, pass \`previous\` with its #id so both stay in the same history. Once the user approves the work, it ships, or other work replaces it, clear its #id with clear_items so the pane holds only what is still open.\n\nThe image goes to the user's screen, not to you. Read the file yourself only if you need to check it.\n\n${SCRATCH_NOTE}`,
    inputSchema: IMAGE_INPUT,
  },
  {
    name: 'show_video',
    title: 'Show video',
    description: `Plays a video file to the user in ${PANE}, in a native player with sound, scrubbing and full frame rate. Accepts MP4, MOV, M4V, WebM and GIF.\n\nUse it without being asked to show recordings: after building or fixing an interactive feature, record a headless Playwright run that clicks through it and play that, rather than asking the user to try it themselves. Also use it for animations and for ad or film cuts you have made.\n\nWhen the video shows work you changed, pass \`changes\`, each with \`at\` (the second it appears), and \`checks\` for what you tested, also with \`at\`. For a fix, record the same steps on the old version and pass that file as \`compare\` with its own \`compare_checks\`; the two play side by side, in sync. Pass \`summary\` only for checks you actually ran, and \`previous\` with an earlier #id when this is a new version of something you showed. You do not see the video.\n\n${SCRATCH_NOTE}`,
    inputSchema: SHOW_INPUT,
  },
  {
    name: 'show_audio',
    title: 'Show audio',
    description: `Plays an audio file to the user in ${PANE}, with a native player. Accepts MP3, WAV, M4A, AAC, OGG and FLAC.\n\nUse it without being asked whenever the user asks to hear something: a sound effect, a voice memo, music, a generated track or a text-to-speech clip you have made. Sound plays once the person presses Play.\n\nPass \`path\` and an optional \`title\`; \`changes\` with \`at\` (the second it appears) and \`checks\` mark moments in the clip like in a video. The person hears it; you do not.\n\n${SCRATCH_NOTE}`,
    inputSchema: SHOW_INPUT,
  },
  {
    name: 'show_document',
    title: 'Show document',
    description: `Shows a local document to the user in ${PANE}. Accepts PDF, Markdown (.md or .markdown) and Mermaid (.mmd or .mermaid); Mermaid fenced blocks in Markdown become diagrams. Use it when the user asks to see or read a report, a PDF, a Markdown document or a diagram you wrote. The person sees it; you do not. Pass path and an optional title. ${SCRATCH_NOTE}`,
    inputSchema: IMAGE_INPUT,
  },
  {
    name: 'show_html',
    title: 'Show HTML',
    description: `Shows a local HTML file to the user in ${PANE}, live in a sandboxed frame at a 1280 by 800 viewport scaled to fit, with Open in browser at its top right. Files beside it (CSS, images, scripts) load from its folder. Accepts .html and .htm files. Use it for HTML reports, page designs and small artifacts you have made. Pass path and an optional title; changes, summary, compare and previous work as for show_image. No URL navigation. The person sees it; you do not.`,
    inputSchema: IMAGE_INPUT,
  },
] as const

export const TOOL_NAMES: ReadonlySet<string> = new Set(TOOLS.map(t => t.name))
