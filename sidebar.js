// Grayson's cmux sidebar: the cmux-sidebar-template replica of the built-in
// workspace sidebar, with his settings and a few changes of his own (see the
// "personal" notes in M, C and workspaceRow).
//
// Copyright (C) 2026 the cmux-sidebar-template contributors.
// This file is a derivative of cmux (https://github.com/manaflow-ai/cmux),
// GPL-3.0-or-later. Layout metrics, colors, menu labels and behaviour are
// transcribed from cmux v0.65.2.2; the grouped drag-and-drop logic is adapted
// from cmux's Examples/CustomSidebars/workspaces.js. See NOTICE.
//
// This program is free software: you can redistribute it and/or modify it
// under the terms of the GNU General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option)
// any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU
// General Public License for details: https://www.gnu.org/licenses/gpl-3.0.html
//
// Install:  cmux-sidebar-build (in Grayson's dotfiles) writes this file to
//           ~/.config/cmux/sidebars/grayson.js with the widget state filled
//           in; see WIDGET_STATE below. On other Macs `cmux-sidebar install`
//           (in skill/scripts) does. cmux names a sidebar after its file.
// Use:      right-click the sidebar toggle button and pick "grayson",
//           or run `cmux sidebar select grayson`.
//
// The built-in sidebar reads its settings (`sidebar.*` in cmux.json) directly.
// A custom sidebar cannot: the data context carries no settings, so SETTINGS
// below mirrors them. The values here match Grayson's cmux.json: compact agent
// status, trailing badge and spinner, and every detail line off.
//
// Where each value comes from (paths in the cmux source tree):
//   rows      Sources/Sidebar/AppKitList/Cells/SidebarWorkspaceRowCellView.swift
//   headers   Sources/Sidebar/AppKitList/Cells/SidebarGroupHeaderRowView.swift,
//             Sources/SidebarWorkspaceGroupHeaderMetrics.swift
//   menus     Sources/Sidebar/AppKitList/Cells/SidebarWorkspaceRowCommands.swift
//   colors    Sources/Sidebar/SidebarAppearanceSupport.swift,
//             Sources/WorkspaceTabColorSettings.swift,
//             Packages/macOS/CmuxFoundation/.../Color/CmuxAccentColor.swift
//   status    Sources/Sidebar/SidebarCompactStatusGlyph.swift (+Resolve)

// --- settings -------------------------------------------------------------------
// Mirrors of the cmux.json keys named in each comment.
const SETTINGS = {
  // The data context does not say whether the window is light or dark; the few
  // colors that are not semantic tokens (accent, washes) are picked from this.
  colorScheme: "dark", // "dark" | "light"
  // app.accentColor custom hex; null uses cmux blue.
  accentHex: null,
  // sidebar.compactAgentStatus: one status glyph before the title instead of
  // the unread badge and the loading spinner.
  compactAgentStatus: true,
  // sidebar.compactStatusIcons: SF Symbol overrides keyed by state, e.g.
  // { needsInput: "bell.fill", unseen: "circlebadge" }.
  compactStatusIcons: { unseen: "circlebadge", needsInput: "bell.fill" },
  // sidebar.notificationBadgePosition / sidebar.loadingSpinnerPosition.
  notificationBadgePosition: "trailing", // "leading" | "trailing"
  loadingSpinnerPosition: "trailing", // "leading" | "trailing"
  // sidebar.showAgentActivity: spinner while a coding agent is working.
  showAgentActivity: true,
  // sidebar.notificationBadgeColor: hex, or null for the accent.
  notificationBadgeColorHex: null,
  // Detail rows (sidebar.show*). The row only draws data the context carries.
  showWorkspaceDescription: false,
  showSSH: false,
  showProgress: false,
  showBranchDirectory: false,
  showPullRequests: false,
  showPorts: false,
  // sidebar.iMessageMode: the latest conversation message under the title.
  iMessageMode: false,
  // workspace todo beta: adds the Status submenu to the row menu.
  workspaceTodo: false,
};

// --- metrics (points, at the default sidebar.fontSize 12.5) -----------------------
const M = {
  // The custom-sidebar host already insets content 6 pt from each edge, which
  // is the built-in rowOuterHorizontalPadding, and adds 8 pt above the first
  // row that the built-in list does not have.
  listTopCorrection: -8,
  rowSpacing: 2, // NSTableView intercellSpacing
  rowCornerRadius: 6,
  rowPaddingVertical: 8, // first line starts 8 pt down, last ends 8 pt up
  rowPaddingLeading: 10, // rowContentHorizontalPadding
  rowPaddingTrailing: 10,
  memberIndent: 12, // SidebarWorkspaceGroupingMetrics.memberIndent
  railInset: 3, // rail x = background x + 4 - 1
  railWidth: 3,
  railVerticalInset: 5,
  railCornerRadius: 1.5,
  titleFontSize: 12.5,
  // The built-in title is an NSTextField sized by its cell: 15 pt tall for
  // 12.5 pt semibold, with the text drawn 2 pt in from the field's edge.
  // SwiftUI Text is 1 pt taller and has no inset, so both are set explicitly.
  titleLineHeight: 15,
  textFieldInset: 2,
  titleRowSpacing: 8, // gap between title-line items
  titleRowSpacingSpinner: 6, // when a leading spinner sits before the title
  detailSpacing: 4, // gap above each detail block
  badgeSide: 16,
  badgeFontSize: 9,
  spinnerSide: 12,
  accessoryFontSize: 9, // pin glyph
  accessorySide: 13, // 9 + 4
  closeSide: 16,
  closeFontSize: 9,
  compactGlyphFontSize: 11,
  compactGlyphPullIn: 4, // glyph sits 4 pt into the leading padding
  // Personal: space between the color rail and the compact status glyph. The
  // built-in pulls the glyph into the leading padding until it almost touches
  // the rail (0 pt here); this keeps the two visibly apart.
  railGlyphGap: 6,
  // Personal: the bell that follows the title while an agent waits on input,
  // and the hollow dot for unseen output.
  bellFontSize: 10,
  bellTitleGap: 4,
  // Personal: the wand after a group coordinator's name.
  coordinatorGlyphFontSize: 10,
  coordinatorGlyphSide: 13,
  // Personal: a row due to be closed out, and the date it shows on hover.
  dueOpacity: 0.45,
  dueTipPaddingHorizontal: 5,
  dueTipPaddingVertical: 1.5,
  dueTipCornerRadius: 4,
  // Personal: the All and Active tabs above the rows.
  filterFontSize: 11,
  filterTabPaddingVertical: 4,
  filterPadding: 2,
  filterCornerRadius: 6,
  filterTabCornerRadius: 4.5,
  filterMarginTop: 8,
  filterMarginBottom: 8,
  // Personal: the search button beside the tabs, square at the bar's height, and
  // the field it opens, whose close mark sits where the button was.
  searchGap: 6,
  searchSide: 26,
  searchFontSize: 11,
  searchCloseFontSize: 9,
  searchLeading: 8,
  searchRows: 8,
  searchPanelGap: 4,
  unseenDotSize: 7,
  // Personal: note lines under the title (built-in status pill sizes).
  noteLineSpacing: 2,
  noteIconFontSize: 8,
  noteIconGap: 3,
  // Personal: the widget band above the rows.
  widgetFontSize: 10,
  widgetIconFontSize: 10,
  widgetIconSide: 12,
  widgetIconGap: 3,
  widgetLineSpacing: 4,
  // Personal: the gap between the usage tiles and the vault lines under them.
  widgetSectionSpacing: 12,
  widgetLineHeight: 14,
  // Personal: the usage tiles (usageTile): forecast, Claude, Codex. Shaded
  // like a sidebar row (6 pt corners), 6 pt apart, 9 pt in from top and
  // bottom and 10 pt from the sides, 5 pt between lines.
  usageTileSpacing: 6,
  usageTilePaddingVertical: 9,
  usageTilePaddingHorizontal: 10,
  usageTileLineGap: 5,
  usageTileBorder: 1,
  usageHeadHeight: 15,
  // SF Symbols draw larger than the mockup's text glyphs (✻ and ⬡ at 10.5
  // pt, 8.5 pt of ink); these sizes give the same ink height.
  usageGlyphFontSize: { claude: 8, codex: 7.5 },
  usageGlyphSide: 12,
  usageGlyphGap: 6,
  usageNameFontSize: 11,
  usageForecastFontSize: 11.5,
  usageDetailFontSize: 10,
  usageEndsFontSize: 9.5,
  // Bars and lines under a name start under the name, past the glyph.
  usageIndent: 18, // usageGlyphSide + usageGlyphGap
  usageBarHeight: 6,
  usageSubBarHeight: 3,
  usageSubGap: 8,
  // The forecast bar's pace tick: 2 pt wide, 3 pt past the bar at each edge.
  usageTickWidth: 2,
  usageTickHeight: 12,
  // Personal: room between the titlebar buttons and the band's first tile:
  // with the host's titlebar inset and listTopCorrection, the tile starts
  // 37 pt below the window's top, as in the approved mockup.
  widgetPaddingTop: 13.5,
  // Personal: in native full screen there are no titlebar buttons, so the
  // band's first tile starts a row's top padding below the sidebar's top.
  // The host keeps hostTitlebarInset above the content either way (31.5 pt,
  // measured on 0.65.2), so the band pulls up through it.
  hostTitlebarInset: 31.5,
  widgetPaddingBottom: 12,
  compactGlyphTitleSpacing: 5,
  // Personal: gap after the agent glyph. Its 13 pt frame already pads the 9 pt
  // symbol by 2 pt a side, so 4 pt (plus the title's 2 pt inset) reads as about
  // the same space as the gap before it.
  agentGlyphTitleSpacing: 4,
  // Personal: the orchestrator card above everything else (orchestratorRow).
  orchestratorGlyphFontSize: 13,
  orchestratorGlyphSide: 17,
  orchestratorGlyphTitleSpacing: 6,
  orchestratorTitleFontSize: 13.5,
  orchestratorTitleLineHeight: 17,
  orchestratorCornerRadius: 8,
  orchestratorPaddingVertical: 9,
  orchestratorMarginHorizontal: 6,
  orchestratorMarginBottom: 4,
  compactDotScale: 0.6, // built-in dots draw at 60% of the symbol size
  descriptionFontSize: 10.5,
  subtitleFontSize: 10,
  detailFontSize: 10,
  smallFontSize: 9,
  branchIconSide: 12, // 9 + 3
  branchIconGap: 3,
  // Group header (SidebarWorkspaceGroupHeaderMetrics, base sizes).
  headerCornerRadius: 4,
  headerPaddingVertical: 5, // groupEditRow; the + (headerPlusFrame) gives a header its 26 pt
  headerPaddingTrailing: 10,
  headerChevronFontSize: 9,
  headerChevronFrame: 14,
  headerIconFontSize: 11,
  // Drawn size of the folder glyph. The built-in requests 11 pt but scales
  // the symbol image into a 14 pt frame; SwiftUI at 11 pt measured 2 pt wider
  // than the built-in on screen, and 9 pt matches it.
  headerIconGlyphSize: 9,
  headerIconFrame: 14,
  headerPinFontSize: 9,
  headerNameFontSize: 11,
  headerUnreadFontSize: 10,
  headerUnreadPadH: 5,
  headerUnreadPadV: 1,
  headerPlusFontSize: 11,
  headerPlusFrame: 26, // the + is clickable over the whole header height
  headerPlusPaddingTrailing: 5,
  // Personal: the new-chat picker (pickerPanel) and its field in the header.
  // Rows and track are the All / Active control's: 2 pt of padding, 4.5 pt
  // row corners. The + sits under the header's folder and labels under its name.
  pickerFieldGap: 9,
  pickerFieldFontSize: 11.5,
  pickerSearchFontSize: 9,
  pickerSearchGap: 3.5, // a text field starts its text 2 pt in
  pickerRowHeight: 24,
  pickerRowPaddingTrailing: 8,
  pickerPlusLeading: 16,
  pickerPlusFrame: 14,
  pickerTextLeading: 38, // pickerPlusLeading + pickerPlusFrame + 8
  pickerFontSize: 12,
  pickerAgeFontSize: 10.5,
  pickerAgeGap: 8,
  pickerSmallFontSize: 11, // "4 older" and "No chats match"
  pickerDividerPaddingVertical: 4,
  pickerDividerPaddingHorizontal: 8,
  pickerPillFontSize: 10,
  pickerPillHeight: 15,
  pickerPillPaddingHorizontal: 5,
  pickerPillCornerRadius: 4,
  pickerReturnFontSize: 9,
  pickerReturnFrame: 14,
  pickerReturnGap: 5,
  pickerMoreFontSize: 7,
  pickerMoreGap: 3.5,
};

// --- colors --------------------------------------------------------------------
const DARK = SETTINGS.colorScheme !== "light";
const C = {
  // cmux blue: sRGB (0, 145, 255) dark, (0, 136, 255) light.
  accent: SETTINGS.accentHex ?? (DARK ? "#0091FF" : "#0088FF"),
  // Multi-selection: accent at 25%.
  multiSelect: (SETTINGS.accentHex ?? (DARK ? "#0091FF" : "#0088FF")) + "40",
  // Hover tracking needs a hoverBackground; the built-in rows have no hover
  // wash, so the tracked color is transparent.
  noWash: "#00000000",
  // Group header whose anchor is selected: labelColor at 8%.
  headerActive: DARK ? "#FFFFFF12" : "#00000012",
  primary: "primary",
  secondary: "secondary",
  // Foregrounds on the selected (accent) row: white, at the built-in opacities.
  selected: "white",
  selected95: "#FFFFFFF2",
  selected90: "#FFFFFFE6",
  selected84: "#FFFFFFD6",
  selected80: "#FFFFFFCC",
  selected75: "#FFFFFFBF",
  selected70: "#FFFFFFB3",
  selected60: "#FFFFFF99",
  selected55: "#FFFFFF8C",
  selectedBadgeFill: "#FFFFFF40", // primary text at 25%
  needsInput: "#FAB00A", // SidebarCompactStatusGlyph.needsInputColor
  // Personal: open decisions waiting on Grayson (pinned-answers' DECISION orange).
  decision: "#DA702C",
  unseen: DARK ? "#0A84FF" : "#007AFF", // systemBlue
  // Personal: faint label color for the unseen-output dot.
  unseenFaint: DARK ? "#FFFFFF66" : "#00000059",
  // Personal: wash on a row whose agent waits on input (needsInput at 12%).
  needsInputTint: "#FAB00A1F",
  // Personal: the All and Active tabs, and a due row's date on hover.
  filterTrack: DARK ? "#FFFFFF0F" : "#0000000D",
  filterTab: DARK ? "#FFFFFF29" : "#FFFFFF",
  dueTip: DARK ? "#403E3C" : "#E6E4D9",
  // Personal: the new-chat picker, on the same track and tab fills.
  pickerName: DARK ? "#FFFFFFEB" : "#000000EB",
  pickerDivider: DARK ? "#FFFFFF17" : "#00000017",
  pickerPill: DARK ? "#FFFFFF24" : "#00000014",
  // Personal: wash on a row its agent highlighted (decision at 22%).
  highlightTint: "#DA702C38",
  error: DARK ? "#FF453A" : "#FF3B30", // systemRed
  // Personal: the usage tiles. Label tones at 85, 55 and 35%, a 4% tile
  // shade, a 10% bar track, the forecast bar at 69%, and systemGreen for a
  // refill.
  usageText: DARK ? "#FFFFFFD9" : "#000000D9",
  usageDim: DARK ? "#FFFFFF8C" : "#0000008C",
  usageFaint: DARK ? "#FFFFFF59" : "#00000059",
  usageTile: DARK ? "#FFFFFF0A" : "#0000000A",
  usageTrack: DARK ? "#FFFFFF1A" : "#0000001A",
  usageForecastBar: DARK ? "#FFFFFFB0" : "#000000B0",
  refill: DARK ? "#30D158" : "#34C759",
  merged: DARK ? "#BF5AF2" : "#AF52DE", // systemPurple
};

// The workspace color palette (WorkspaceTabColorSettings.originalPRPalette).
const PALETTE = [
  ["Red", "#C0392B"], ["Crimson", "#922B21"], ["Orange", "#A04000"],
  ["Amber", "#7D6608"], ["Olive", "#4A5C18"], ["Green", "#196F3D"],
  ["Teal", "#006B6B"], ["Aqua", "#0E6B8C"], ["Blue", "#1565C0"],
  ["Navy", "#1A5276"], ["Indigo", "#283593"], ["Purple", "#6A1B9A"],
  ["Magenta", "#AD1457"], ["Rose", "#880E4F"], ["Brown", "#7B3F00"],
  ["Charcoal", "#3E4B5E"],
];

// Rail color: the workspace color brightened the way
// WorkspaceTabColorSettings.brightenedForDarkAppearance does (forceBright is
// on for the left-rail style), drawn at 95% opacity.
function railColor(hex) {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex ?? "");
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  const s = max === 0 ? 0 : d / max;
  const v = max;
  const v2 = Math.min(1, Math.max(v, 0.62) + (1 - v) * 0.28);
  const s2 = s <= 0.08 ? s : Math.min(1, s + (1 - s) * 0.12);
  // HSV back to RGB.
  const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v2 * (1 - s2), q = v2 * (1 - f * s2), t = v2 * (1 - (1 - f) * s2);
  const [rr, gg, bb] = [[v2, t, p], [q, v2, p], [p, v2, t], [p, q, v2], [t, p, v2], [v2, p, q]][i % 6];
  const to = (x) => Math.round(x * 255).toString(16).padStart(2, "0");
  return "#" + to(rr) + to(gg) + to(bb) + "F2";
}

// --- optimistic UI ------------------------------------------------------------------
// Each user action flips local state in the same frame; the cmux command runs
// behind it and the data context (refreshed about once a second) reconciles.
// Every override clears itself once the data agrees, or after a while when it
// never does: cmux refused the command, or a later change overtook it.
const OVERRIDE_SECONDS = 5;
const CLOSE_SECONDS = 30; // cmux-sidebar-close gives the chat 15 s to exit
const lapsed = (o, seconds = OVERRIDE_SECONDS) => nowEpoch() - o.at > seconds;

let selectOverride = null; // { id, at }
const [selectTick, setSelectTick] = signal(0);

function isSelected(w) {
  selectTick();
  if (!w) return false;
  if (selectOverride) {
    if (data.selectedId() === selectOverride.id || lapsed(selectOverride)) selectOverride = null;
    else return w.id === selectOverride.id;
  }
  return !!w.selected;
}

function selectWorkspace(id) {
  if (!id) return;
  selectOverride = { id, at: nowEpoch() };
  setSelectTick(selectTick() + 1);
  cmux("workspace.select", { workspace_id: id });
}

const closedOverride = new Map(); // workspace id -> { at }
const [closeTick, setCloseTick] = signal(0);

let orderOverride = null; // { ids, at }
const [orderTick, setOrderTick] = signal(0);

function setOrderOverride(ids) {
  orderOverride = { ids, at: nowEpoch() };
  setOrderTick(orderTick() + 1);
}

function visibleWorkspaces() {
  closeTick();
  orderTick();
  let ws = (data.workspaces() ?? []).filter((w) => !HIDDEN_TITLES.includes(w.title));
  for (const [id, o] of Array.from(closedOverride)) {
    if (!ws.some((w) => w.id === id) || lapsed(o, CLOSE_SECONDS)) closedOverride.delete(id);
  }
  ws = ws.filter((w) => !closedOverride.has(w.id));
  if (orderOverride) {
    const actual = ws.map((w) => w.id).join(",");
    const wanted = orderOverride.ids.filter((id) => ws.some((w) => w.id === id)).join(",");
    if (actual === wanted || lapsed(orderOverride)) {
      orderOverride = null;
    } else {
      const rank = new Map(orderOverride.ids.map((id, i) => [id, i]));
      ws = [...ws].sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
    }
  }
  return ws;
}

// The row's x and the "Close Workspace(s)" menu item are explicit closes, so
// they pass force: without it cmux refuses any workspace with a running
// process ("confirmation_required"), which is every dtach chat tab, and the row
// hidden here would come back. For a dtach chat a
// close only detaches the viewer; the chat keeps running.
function closeWorkspace(id) {
  closedOverride.set(id, { at: nowEpoch() });
  setCloseTick(closeTick() + 1);
  cmux("workspace.close", { workspace_id: id, force: true });
}

// Personal: the row's x ends the chat as well as closing its workspace, where
// "Close Workspace" in the menu only detaches it. A custom sidebar cannot run a
// process, so a hidden, unfocused workspace runs cmux-sidebar-close, which types
// /exit into the dtach chat (SIGTERM after 15 s), force-closes the workspace and
// then itself. Run from the repo directly (no widget state), it closes only.
function endAndClose(id) {
  if (!widget("close")) { closeWorkspace(id); return; }
  closedOverride.set(id, { at: nowEpoch() });
  setCloseTick(closeTick() + 1);
  cmux("workspace.create", {
    title: HIDDEN_TITLES[2],
    initial_command: widget("close") + " " + id,
    focus: false,
  });
}

// Multi-select: Cmd-click toggles, Shift-click extends over the visible order,
// a plain click clears it and selects. Menu actions apply to the selection
// when the clicked row is part of it.
const multiSelected = new Set();
const [multiTick, setMultiTick] = signal(0);
let lastClickedId = null;

function isMultiSelected(w) {
  multiTick();
  return !!w && multiSelected.has(w.id);
}

function clearMultiSelect() {
  if (multiSelected.size === 0) return;
  multiSelected.clear();
  setMultiTick(multiTick() + 1);
}

function visibleRowIds() {
  return flatEntries().filter((e) => e.kind === "ws").map((e) => e.wsId);
}

function handleRowClick(w, payload) {
  const id = w.id;
  if (payload && payload.cmd) {
    if (multiSelected.has(id)) multiSelected.delete(id);
    else multiSelected.add(id);
    setMultiTick(multiTick() + 1);
  } else if (payload && payload.shift && lastClickedId) {
    const order = visibleRowIds();
    const a = order.indexOf(lastClickedId);
    const b = order.indexOf(id);
    if (a >= 0 && b >= 0) {
      for (const rid of order.slice(Math.min(a, b), Math.max(a, b) + 1)) multiSelected.add(rid);
      setMultiTick(multiTick() + 1);
    }
  } else {
    clearMultiSelect();
    selectWorkspace(id);
    // Opening a workspace reads it: clear its unread mark (the same verb as
    // the "Mark Workspace as Read" menu item). Cmd- and Shift-clicks only
    // change the multi-selection, so they leave it.
    if ((w.unread ?? 0) > 0) cmux("workspace.action", { action: "mark_read", workspace_id: id });
    dismissSummary(w);
  }
  lastClickedId = id;
}

function bulkIds(w) {
  multiTick();
  if (w && multiSelected.has(w.id)) return Array.from(multiSelected);
  return w ? [w.id] : [];
}

// Personal: a close that takes two or more workspaces waits for a confirm bar
// at the top of the list (a sidebar has no dialog). The built-in asks the same
// before "Close other tabs"; without it one row's slip in the context menu
// closed every chat but one (2026-12-12). A single close runs at once.
const [pendingClose, setPendingClose] = signal(null); // { text, run }

function askClose(count, run) {
  if (count < 1) return;
  if (count === 1) { run(); return; }
  setPendingClose({ text: "Close " + count + " workspaces?", run });
}

function closeConfirmBar() {
  return If(() => !!pendingClose(), () => HStack({ spacing: 10 }, [
    Text(() => pendingClose()?.text ?? "").font(M.titleFontSize).weight("semibold").lineLimit(1),
    Spacer({ minLength: 0 }),
    HStack({ spacing: 0 }, [Text("Cancel").font(M.titleFontSize).color(C.secondary)])
      .cursor("pointer").onTap(() => setPendingClose(null)),
    HStack({ spacing: 0 }, [Text("Close").font(M.titleFontSize).weight("semibold").color(C.error)])
      .cursor("pointer").onTap(() => {
        const p = pendingClose();
        setPendingClose(null);
        p?.run();
      }),
  ])
    .paddingLeading(M.rowPaddingLeading)
    .paddingTrailing(M.rowPaddingTrailing)
    .paddingVertical(M.rowPaddingVertical)
    .background(C.headerActive)
    .frame({ maxWidth: "infinity" }));
}

const titleOverride = new Map(); // workspace id -> { title, at }
const [titleTick, setTitleTick] = signal(0);

function displayTitle(w) {
  titleTick();
  if (!w) return "";
  if (titleOverride.has(w.id)) {
    const o = titleOverride.get(w.id);
    if (w.title === o.title || lapsed(o)) titleOverride.delete(w.id);
    else return o.title + tabSuffix(w);
  }
  return w.title + tabSuffix(w);
}

// Personal: " (n)" after the name when the workspace holds two or more chat
// tabs, so a second tab is never hidden behind the selected one. The count
// comes from the widget state (`tabs`, by workspace id).
function tabSuffix(w) {
  const n = widget("tabs")?.[w.id] ?? 0;
  return n >= 2 ? " (" + n + ")" : "";
}

// Inline editors. A row being edited gets a new key (":edit" or ":desc"), so
// the keyed list remounts it as an editor; Return commits, Escape cancels.
const [editing, setEditing] = signal(null); // { id, field: "title"|"description"|"group" }

const collapseOverride = new Map(); // group id -> { collapsed, at }
const [collapseTick, setCollapseTick] = signal(0);

function isCollapsed(g) {
  collapseTick();
  if (!g) return false;
  if (collapseOverride.has(g.id)) {
    const o = collapseOverride.get(g.id);
    if (o.collapsed === g.collapsed || lapsed(o)) collapseOverride.delete(g.id);
    else return o.collapsed;
  }
  return !!g.collapsed;
}

function toggleCollapse(g) {
  const next = !isCollapsed(g);
  collapseOverride.set(g.id, { collapsed: next, at: nowEpoch() });
  setCollapseTick(collapseTick() + 1);
  cmux(next ? "workspace.group.collapse" : "workspace.group.expand", { group_id: g.id });
}

// --- due rows and the All / Active filter (personal) --------------------------------
// From cmux-sidebar-build: `due`, the last activity by workspace id of rows a
// coordinator may close out (`coord stale`, less those with open pins), and
// `recent`, rows with a chat at work or active in the last 10 minutes. A build
// can be a minute old, so cmux's live state is read first.
const live = (w) => (w?.agents ?? []).some((a) => a.status === "working" || a.status === "needs_input");
const dueSince = (w) => (w && !live(w) && !decisionsOf(w) ? widget("due")?.[w.id] ?? 0 : 0);
// Active: at work, active in the last 10 minutes, or waiting on Grayson for an
// answer (the bell) or a decision (an open pin).
const isActiveChat = (w) => live(w) || decisionsOf(w) > 0 || (widget("recent") ?? []).includes(w?.id);

// A tap this load, else the saved choice in the widget state: a reload of this
// file starts every signal over.
const [tappedFilter, setFilter] = signal(null);
const filter = () => tappedFilter() ?? (widget("filter") === "active" ? "active" : "all");
// A coordinator is listed with any active chat of its group, idle or not.
const listed = (w) => filter() === "all" || isActiveChat(w) || (isCoordinatorRow(w) && membersOf(w.group).some(isActiveChat));

function chooseFilter(next) {
  if (filter() === next) return;
  setFilter(next);
  if (widget("filterCmd")) {
    cmux("workspace.create", { title: FILTER_TITLE, initial_command: widget("filterCmd") + " " + next, focus: false });
  }
}

// --- data helpers ------------------------------------------------------------------
const groupById = (id) => (data.groups() ?? []).find((g) => g.id === id);
const workspaceById = (id) => (data.workspaces() ?? []).find((w) => w.id === id);
const membersOf = (id) => visibleWorkspaces().filter((w) => w.group === id);
// The anchor workspace IS the group header; it has no row of its own.
// A group's coordinator chat (AGENTS.md "Group coordinators") leads its group:
// its rows come first, in their own order, then the rest in theirs.
const isCoordinatorRow = (w) => !!w && (widget("coordinators") ?? []).includes(w.id);
// Its name is followed by a teal wand, the orchestrator's color.
const COORDINATOR_GLYPH = "wand.and.stars";
// Its due rows come last, the latest active of them first.
const memberRowsOf = (id) => {
  const g = groupById(id);
  const rows = membersOf(id).filter((w) => (!g || w.id !== g.anchorId) && listed(w));
  const due = rows.filter(dueSince).sort((a, b) => dueSince(b) - dueSince(a));
  const rest = rows.filter((w) => !dueSince(w));
  return [...rest.filter(isCoordinatorRow), ...rest.filter((w) => !isCoordinatorRow(w)), ...due];
};
const isAnchor = (w) => !!w && (data.groups() ?? []).some((g) => g.anchorId === w.id);

// Personal: the chat titled "orchestrator" leads every other chat. It is drawn
// as its own card above the list (orchestratorRow) and left out of the
// Reorderable, so it cannot be dragged, reordered, regrouped or unpinned.
const ORCHESTRATOR_TITLE = "orchestrator";
const isOrchestrator = (w) => !!w && (w.title ?? "").trim().toLowerCase() === ORCHESTRATOR_TITLE;
const orchestratorWs = () => visibleWorkspaces().find(isOrchestrator) ?? null;

// One flat entry list for the Reorderable: group headers (fixed), the open
// new-chat picker (fixed, under its header) and rows.
// A group renders at its anchor's position; pinned groups and pinned
// ungrouped workspaces float to the top, as in the built-in list.
const flatEntries = computed(() => {
  const ws = visibleWorkspaces().filter((w) => !isOrchestrator(w));
  const groups = new Map((data.groups() ?? []).map((g) => [g.id, g]));
  const ed = editing();
  const suffix = (id) => (ed && ed.id === id ? ":" + ed.field : "");
  const wsEntry = (w, groupId) => ({
    kind: "ws",
    id: w.id + suffix(w.id),
    wsId: w.id,
    editField: ed && ed.id === w.id ? ed.field : null,
    groupId,
  });
  const groupSection = (g) => {
    // Active leaves out a group with no active chat, its header's own tabs included.
    // One with the picker open stays.
    if (filter() === "active" && !pickerIn(g.id) && !membersOf(g.id).some(isActiveChat)) return [];
    const hid = "h:" + g.id;
    const out = [{ kind: "header", id: hid + suffix(hid), groupId: g.id, editField: ed && ed.id === hid ? ed.field : null }];
    if (pickerIn(g.id)) out.push({ kind: "picker", id: PICKER_KEY + g.id, groupId: g.id });
    if (!isCollapsed(g)) {
      for (const m of memberRowsOf(g.id)) out.push(wsEntry(m, g.id));
    }
    return out;
  };
  const pinned = [];
  const rest = [];
  const seen = new Set();
  for (const w of ws) {
    if (w.group && groups.has(w.group)) {
      const g = groups.get(w.group);
      const anchorHere = w.id === g.anchorId || !ws.some((x) => x.id === g.anchorId);
      if (seen.has(g.id) || !anchorHere) continue;
      seen.add(g.id);
      (g.pinned ? pinned : rest).push(...groupSection(g));
    } else if (!w.group && listed(w)) {
      (w.pinned ? pinned : rest).push(wsEntry(w, null));
    }
  }
  for (const g of groups.values()) {
    if (!seen.has(g.id) && ws.some((x) => x.group === g.id)) {
      seen.add(g.id);
      (g.pinned ? pinned : rest).push(...groupSection(g));
    }
  }
  return [...pinned, ...rest];
});

// --- status ------------------------------------------------------------------------
// Compact status kind for a workspace, following SidebarCompactStatusGlyph's
// precedence with the inputs the data context carries: agent sessions
// (needs_input, working with running children, working, idle), pull requests
// and the git branch. Error and waiting states come from agent status entries
// the context does not expose, so they never appear here.
function compactKind(w) {
  if (!w) return "terminal";
  const agents = (w.agents ?? []).filter((a) => a.status !== "ended");
  let kind;
  if (agents.some((a) => a.status === "needs_input")) kind = "needsInput";
  else if (agents.some((a) => a.status === "working" && (a.children ?? []).some((c) => c.running))) kind = "subagents";
  else if (agents.some((a) => a.status === "working")) kind = "running";
  else if (w.pr && !w.pr.stale) kind = w.pr.status === "merged" ? "pullRequestMerged" : (w.pr.status === "closed" ? "pullRequestClosed" : "pullRequestOpen");
  else if (agents.length > 0) kind = "idle";
  else if (w.branch) kind = "branch";
  else kind = "terminal";
  // Unread turns a settled row "unseen"; louder states keep their glyph.
  if ((w.unread ?? 0) > 0 && ["pullRequestOpen", "pullRequestMerged", "pullRequestClosed", "idle", "branch", "terminal"].includes(kind)) {
    kind = "unseen";
  }
  return kind;
}

const GLYPH_SYMBOL = {
  error: "exclamationmark.triangle.fill",
  needsInput: "circle.fill",
  subagents: "point.3.filled.connected.trianglepath.dotted",
  running: "circle.fill",
  waiting: "hourglass",
  unseen: "circle.fill",
  pullRequestOpen: "arrow.triangle.pull",
  pullRequestMerged: "arrow.triangle.merge",
  pullRequestClosed: "arrow.triangle.pull",
  idle: "checkmark.circle",
  branch: "arrow.triangle.branch",
  terminal: null, // a plain terminal draws nothing unless configured
};
const DOT_KINDS = ["needsInput", "running", "unseen"];

function glyphSymbol(kind) {
  return SETTINGS.compactStatusIcons[kind] ?? GLYPH_SYMBOL[kind] ?? null;
}

function glyphSize(kind) {
  const custom = SETTINGS.compactStatusIcons[kind] != null;
  return M.compactGlyphFontSize * (!custom && DOT_KINDS.includes(kind) ? M.compactDotScale : 1);
}

function glyphColor(kind, selected) {
  if (selected) return C.selected95;
  switch (kind) {
    case "error": return C.error;
    case "needsInput": return C.needsInput;
    case "unseen": return C.unseen;
    case "pullRequestMerged": return C.merged;
    default: return C.secondary;
  }
}

// Group header roll-up: the loudest attention state among the workspaces the
// header stands for (the anchor while expanded, every member when collapsed).
const GROUP_RANK = { error: 0, needsInput: 1, subagents: 2, running: 3, waiting: 4, unseen: 5 };
function groupKind(g) {
  if (!g) return null;
  const ids = isCollapsed(g) ? membersOf(g.id).map((w) => w.id) : [g.anchorId];
  let best = null;
  for (const id of ids) {
    const k = compactKind(workspaceById(id));
    if (GROUP_RANK[k] === undefined) continue;
    if (best === null || GROUP_RANK[k] < GROUP_RANK[best]) best = k;
  }
  return best;
}

// Personal: which state, if any, draws in the leading glyph slot. Waiting on
// input moves to a bell after the title (titleBell); idle, finished, pull
// request, branch and plain terminal rows draw nothing.
const LEADING_KINDS = ["running", "subagents", "unseen"];
function leadingKind(w) {
  const k = compactKind(w);
  return LEADING_KINDS.includes(k) ? k : null;
}
const titleBell = (w) => compactKind(w) === "needsInput";

// Personal: a working agent (with or without running subagents) gets the
// progress.indicator symbol in the leading slot, standing still. Turning it on
// each clock tick makes the host animate every working row without a pause,
// which took about 30% of cmux's main thread against 5 to 11% still.
const spinnerKind = (k) => k === "running" || k === "subagents";

const agentRunning = (w) => SETTINGS.showAgentActivity && (w?.agents ?? []).some((a) => a.status === "working");

// --- drop resolution -----------------------------------------------------------------
// `index` is the dragged row's slot in the flat list (headers and an open
// picker included).
// `extra.side` resolves the ambiguous boundary slot ("above" nests with the row
// above, "below" with the row below). Dragging a header, or the picker under it,
// moves its whole group.
function handleMove(id, index, extra) {
  const ws = visibleWorkspaces();
  if (id.startsWith(PICKER_KEY)) {
    handleMove("h:" + id.slice(PICKER_KEY.length), index - 1, extra); // its header's slot
    return;
  }

  if (extra && extra.block && id.startsWith("h:")) {
    const gid = id.slice(2);
    const memberIds = new Set(membersOf(gid).map((w) => w.id));
    const entries = flatEntries().filter((e) => e.id !== id && e.groupId !== gid);
    const nextEntry = entries.slice(index).find((e) => e.kind === "ws" || e.kind === "header");
    const nextId = nextEntry
      ? (nextEntry.kind === "header" ? groupById(nextEntry.groupId)?.anchorId : nextEntry.wsId)
      : null;
    const anchorId = groupById(gid)?.anchorId;
    const blockIds = ws.map((x) => x.id).filter((x) => memberIds.has(x));
    if (anchorId && blockIds.includes(anchorId)) {
      blockIds.splice(blockIds.indexOf(anchorId), 1);
      blockIds.unshift(anchorId);
    }
    const rest = ws.map((x) => x.id).filter((x) => !memberIds.has(x));
    let insertAt = nextId ? rest.indexOf(nextId) : rest.length;
    if (insertAt < 0) insertAt = rest.length;
    const full = [...rest.slice(0, insertAt), ...blockIds, ...rest.slice(insertAt)];
    setOrderOverride(full);
    cmux("workspace.reorder_many", { workspace_ids: JSON.stringify(full) });
    return;
  }

  const dragged = ws.find((w) => w.id === id);
  if (!dragged) return;

  multiTick();
  const bulk = multiSelected.has(id) && multiSelected.size > 1;
  const movingIds = bulk ? visibleRowIds().filter((rid) => multiSelected.has(rid) || rid === id) : [id];
  const moving = new Set(movingIds);

  const entries = flatEntries().filter((e) => e.id !== id);
  let prev = null;
  for (let i = index - 1; i >= 0; i -= 1) {
    const e = entries[i];
    if (e.kind === "ws" && moving.has(e.wsId)) continue;
    prev = e;
    break;
  }
  const stays = (e) => !(e.kind === "ws" && moving.has(e.wsId));
  const nextEntry = entries.slice(index).find((e) => {
    if (e.kind === "header") return !moving.has(groupById(e.groupId)?.anchorId);
    return e.kind === "ws" && stays(e);
  });
  const nextAny = entries.slice(index).find(stays) ?? null;
  const nextRefId = nextEntry
    ? (nextEntry.kind === "header" ? groupById(nextEntry.groupId)?.anchorId : nextEntry.wsId)
    : null;
  const nextWorkspace = nextRefId ? ws.find((w) => w.id === nextRefId) : null;

  let container;
  if (extra && extra.side === "below") {
    container = nextAny && nextAny.kind !== "header" ? nextAny.groupId : null;
  } else {
    container = prev ? prev.groupId : null;
    if (prev && prev.kind !== "ws") {
      const g = groupById(prev.groupId);
      if (g && isCollapsed(g) && dragged.group !== g.id) container = null;
    }
  }

  for (const rid of movingIds) {
    const row = ws.find((w) => w.id === rid);
    if (!row) continue;
    if ((row.group ?? null) !== container) {
      if (container) cmux("workspace.group.add", { group_id: container, workspace_id: rid });
      else cmux("workspace.group.remove", { workspace_id: rid });
    }
  }

  if (bulk) {
    const rest = ws.map((x) => x.id).filter((x) => !moving.has(x));
    let insertAt = nextWorkspace ? rest.indexOf(nextWorkspace.id) : rest.length;
    if (insertAt < 0) insertAt = rest.length;
    const full = [...rest.slice(0, insertAt), ...movingIds, ...rest.slice(insertAt)];
    setOrderOverride(full);
    cmux("workspace.reorder_many", { workspace_ids: JSON.stringify(full) });
    clearMultiSelect();
    return;
  }

  if (nextWorkspace) {
    const from = ws.findIndex((w) => w.id === dragged.id);
    const before = ws.findIndex((w) => w.id === nextWorkspace.id);
    cmux("workspace.reorder", { workspace_id: id, index: from < before ? before - 1 : before });
  } else {
    cmux("workspace.reorder", { workspace_id: id, index: ws.length - 1 });
  }
  clearMultiSelect();
}

// --- small builders -------------------------------------------------------------------
// Conditional view: mounts `build()` while `cond()` is true and removes it
// otherwise. The runtime has no conditional helper, but a keyed ForEach over
// zero or one item gives exactly that, and works inside menus too.
function If(cond, build) {
  return ForEach({ items: () => (cond() ? [true] : []), key: () => "on" }, () => build());
}

// Personal: per-workspace notes written by cmux-sidebar-note (Grayson's
// dotfiles). A custom sidebar cannot read `cmux set-status` entries, so the
// notes travel in the workspace's progress label, which the built-in sidebar
// does not draw with sidebar.showProgress off:
//   notes:summary=<percent-encoded>&last=<percent-encoded>
function notesOf(w) {
  const label = w?.progress?.label ?? "";
  if (!label.startsWith("notes:")) return {};
  const out = {};
  for (const part of label.slice("notes:".length).split("&")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    try {
      out[decodeURIComponent(part.slice(0, eq))] = decodeURIComponent(part.slice(eq + 1));
    } catch (e) {
      // A malformed pair is skipped; the rest still show.
    }
  }
  return out;
}

// Symbols match the --icon the hooks gave the built-in pills.
const NOTE_ICONS = { summary: "text.bubble", last: "clock", highlight: "flag.fill" };
// Personal: a highlight's reason leads, above the summary.
const NOTE_ORDER = ["highlight", "summary", "last"];

// Local "9:54 AM", the format the hooks write into the `last` note.
function shortClock(epoch) {
  const d = new Date(epoch * 1000);
  const h = d.getHours();
  return ((h + 11) % 12 + 1) + ":" + String(d.getMinutes()).padStart(2, "0") + (h < 12 ? " AM" : " PM");
}

// "Dec 20, 9:41 PM".
function dayAndClock(epoch) {
  const d = new Date(epoch * 1000);
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
  return month + " " + d.getDate() + ", " + shortClock(epoch);
}

// Personal: a plain click on a row hides its summary until the hooks write a
// new one. The note itself lives in cmux (the workspace's progress label), and
// a custom sidebar cannot change it, so the click opens a hidden, unfocused
// workspace running cmux-sidebar-dismiss, which clears the note and the
// built-in's summary pill and closes itself; DISMISS_TITLE keeps that
// workspace out of the rows. Until the note is gone (about a second) the
// summary is hidden from this file's memory, which a reload of the file
// forgets. Run from the repo directly (no widget state), only the memory hides
// it.
const DISMISS_TITLE = "cmux-sidebar-dismiss";
// Titles of the hidden helper workspaces the sidebar opens; never shown as rows.
const FILTER_TITLE = "cmux-sidebar-filter";
const HIDDEN_TITLES = [DISMISS_TITLE, FILTER_TITLE, "cmux-sidebar-agent-window", "cmux-sidebar-close"];
const dismissedSummary = new Map();
const [dismissTick, setDismissTick] = signal(0);

function dismissSummary(w) {
  const summary = notesOf(w).summary;
  if (!summary || dismissedSummary.get(w.id) === summary) return;
  dismissedSummary.set(w.id, summary);
  setDismissTick(dismissTick() + 1);
  if (widget("dismiss")) {
    cmux("workspace.create", {
      title: DISMISS_TITLE,
      initial_command: widget("dismiss") + " " + w.id,
      focus: false,
    });
  }
}

// The note lines for one row: summary, then last, then any other keys.
// Personal: `decisions` is drawn as the badge, not as a line; `agent` and
// `orchestrated` are flags for the glyph and its color. The assignment is hover help.
function noteLines(w) {
  dismissTick();
  const notes = notesOf(w);
  delete notes.decisions;
  delete notes.agent;
  delete notes.orchestrated;
  delete notes.assignment;
  if (w && notes.summary && dismissedSummary.get(w.id) === notes.summary) delete notes.summary;
  if (!notes.last && w?.latestAt) notes.last = shortClock(w.latestAt);
  const keys = [...NOTE_ORDER.filter((k) => notes[k]), ...Object.keys(notes).filter((k) => !NOTE_ORDER.includes(k) && notes[k])];
  return keys.map((key) => ({ key, text: notes[key], icon: NOTE_ICONS[key] ?? null }));
}

function homeShortened(path) {
  return (path ?? "").replace(/^\/Users\/[^/]+(?=\/|$)/, "~");
}

// Fixed horizontal gap for elements that cannot absorb the space in their
// own frame, such as filled badges. Padding falls inside the background.
function Gap(width) {
  return Rectangle().fill("clear").frame({ width, height: 1 });
}

// Personal: true while the chat's agent has highlighted it (the Needs
// attention pane's highlight_chat, via the `highlight` note).
function isHighlighted(w) {
  return !!notesOf(w).highlight;
}

// Personal: which agent runs the chat, from the `agent` note that codex-tab
// and claude-attach write (`codex` or `claude`), as an SF Symbol drawn before
// the title: a hexagon for Codex, an asterisk (Claude's spark) for Claude.
// No note, no glyph.
const AGENT_GLYPHS = { codex: "hexagon", claude: "asterisk" };
// Personal: managed chats share the controller's teal. Project rails stay intact.
// Selected rows use white for contrast against the accent fill.
const AGENT_COLORS = { codex: "#10A37F", claude: "#D97757" };
const ORCHESTRATOR_TEAL = "#25C4CA";
function agentColor(w) {
  const notes = notesOf(w);
  return notes.orchestrated === "1" ? ORCHESTRATOR_TEAL : AGENT_COLORS[notes.agent];
}
function agentGlyph(w) {
  return AGENT_GLYPHS[notesOf(w).agent] ?? null;
}

// Personal: the chat's open decisions, from the `decisions` note that the
// Needs attention pane (dock/) writes.
function decisionsOf(w) {
  const n = parseInt(notesOf(w).decisions ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// Count badge: a 16 pt circle, 9 pt semibold count. Personal: open decisions
// take the badge in orange (also on the selected row); otherwise the unread
// count, accent fill (white 25% on the selected row).
function unreadBadge(w) {
  const decisions = () => decisionsOf(w());
  return ZStack({}, [
    Circle({ size: M.badgeSide })
      .fill(() => (decisions() > 0 ? C.decision
        : isSelected(w()) ? C.selectedBadgeFill : (SETTINGS.notificationBadgeColorHex ?? C.accent))),
    Text(() => String(decisions() > 0 ? decisions() : (w()?.unread ?? "")))
      .font(M.badgeFontSize).weight("semibold").color(C.selected),
  ]).frame({ width: M.badgeSide, height: M.badgeSide });
}

// Agent activity spinner (native indeterminate progress indicator).
function spinner() {
  return ProgressView().frame({ width: M.spinnerSide, height: M.spinnerSide });
}

// --- workspace row --------------------------------------------------------------------
// Right-click menu, in the built-in order (SidebarWorkspaceRowMenuBuilder).
// Items whose presence depends on live state (group membership, a color, a
// description, a remote) are wrapped in If() so the menu tracks the data.
// Items the built-in shows disabled are left out: menu items here have no
// disabled state.
function workspaceMenu(w, entry) {
  const id = () => w()?.id;
  const multi = () => bulkIds(w()).length > 1;
  const each = (fn) => () => { for (const wid of bulkIds(w())) fn(wid); };
  const act = (action, extra) => each((wid) => cmux("workspace.action", { action, workspace_id: wid, ...(extra ?? {}) }));
  // cmux's close_others/below/above, counted over the visible list for askClose.
  const closeSide = (side) => () => {
    const ids = visibleWorkspaces().map((x) => x.id);
    const i = ids.indexOf(id());
    const n = side === "others" ? ids.length - 1 : side === "below" ? ids.length - 1 - i : i;
    askClose(n, act("close_" + side));
  };
  const label = (many, one) => () => (multi() ? many : one);
  const notAnchor = () => !isAnchor(w());
  return [
    Button(() => (w()?.pinned ? (multi() ? "Unpin Workspaces" : "Unpin Workspace") : (multi() ? "Pin Workspaces" : "Pin Workspace")),
      () => act(w()?.pinned ? "unpin" : "pin")()),
    Button("New Empty Workspace Group", () => cmux("workspace.group.create", { name: "" })),
    // A group's anchor is the group header, so it gets no group items.
    If(notAnchor, () => Button(label("New Group from Selection", "New Group from Workspace"), () => {
      cmux("workspace.group.create", { name: "", child_workspace_ids: JSON.stringify(bulkIds(w())) });
      clearMultiSelect();
    })),
    If(() => notAnchor() && (data.groups() ?? []).length > 0, () => Menu("Move to Group", [
      ForEach({ items: () => (data.groups() ?? []).filter((g) => g.id !== w()?.group), key: (g) => g.id }, (g) =>
        Button(() => g()?.name ?? "", each((wid) => cmux("workspace.group.add", { group_id: g().id, workspace_id: wid })))),
    ])),
    If(() => notAnchor() && !!w()?.group, () => Button("Remove from Group",
      each((wid) => cmux("workspace.group.remove", { workspace_id: wid })))),
    Divider(),
    If(() => SETTINGS.workspaceTodo, () => Group([
      Menu("Status", [
        ...[["todo", "To Do"], ["working", "Working"], ["needs-attention", "Needs Attention"], ["review", "Review"], ["done", "Done"]]
          .map(([lane, text]) => Button(text, () => cmux("workspace.status.set", { workspace_id: id(), status: lane }))),
        Divider(),
        Button("Automatic", () => cmux("workspace.status.set", { workspace_id: id(), status: "auto" })),
      ]),
      Button(label("Mark Workspaces as Done", "Mark Workspace as Done"),
        each((wid) => cmux("workspace.status.set", { workspace_id: wid, status: "done" }))),
      Divider(),
    ])),
    Button("Rename Workspace…", () => setEditing({ id: id(), field: "title" })),
    Button("Edit Workspace Description…", () => setEditing({ id: id(), field: "description" })),
    If(() => !!w()?.description, () => Button("Clear Workspace Description", act("clear_description"))),
    If(() => !!w()?.remote, () => Group([
      Divider(),
      Button(label("Reconnect Workspaces", "Reconnect Workspace"), each((wid) => cmux("workspace.remote.reconnect", { workspace_id: wid }))),
      Button(label("Disconnect Workspaces", "Disconnect Workspace"), each((wid) => cmux("workspace.remote.disconnect", { workspace_id: wid }))),
    ])),
    Menu("Workspace Color", [
      If(() => !!w()?.color, () => Group([Button("Clear Color", act("clear_color")), Divider()])),
      ...PALETTE.map(([name, hex]) => Button(name, act("set_color", { color: hex }))),
    ]),
    Divider(),
    Button("Move Up", act("move_up")),
    Button("Move Down", act("move_down")),
    Button("Move to Top", act("move_top")),
    Divider(),
    Button(label("Close Workspaces", "Close Workspace"), () => {
      const ids = bulkIds(w());
      askClose(ids.length, () => {
        for (const wid of ids) closeWorkspace(wid);
        clearMultiSelect();
      });
    }),
    Menu("Close…", [
      Button("Close Other Workspaces", closeSide("others")),
      Button("Close Workspaces Below", closeSide("below")),
      Button("Close Workspaces Above", closeSide("above")),
    ]),
    Divider(),
    If(() => (w()?.unread ?? 0) > 0, () => Button(label("Mark Workspaces as Read", "Mark Workspace as Read"), act("mark_read"))),
    If(() => !((w()?.unread ?? 0) > 0), () => Button(label("Mark Workspaces as Unread", "Mark Workspace as Unread"), act("mark_unread"))),
    Button(label("Clear Latest Notifications", "Clear Latest Notification"),
      each((wid) => cmux("notification.clear", { workspace_id: wid }))),
    Divider(),
    Button(label("Copy Workspace IDs", "Copy Workspace ID"), () =>
      clipboard.write(bulkIds(w()).map((wid) => "workspace_id=" + wid).join("\n\n"))),
    If(() => !multi() && !!w()?.directory, () => Button("Show in Finder", () => openURL("file://" + encodeURI(w().directory)))),
  ];
}

// One detail line under the title, mounted only while `text()` is non-empty.
function detailLine(text, style) {
  return If(() => !!text(), () =>
    Text(text)
      .font(style.size)
      .weight(style.weight ?? "regular")
      .monospaced(style.mono ?? false)
      .color(style.color)
      .lineLimit(style.lines ?? 1)
      .truncation(style.truncation ?? "tail")
      .paddingTop(M.detailSpacing)
      .paddingLeading(M.textFieldInset)
      .frame({ maxWidth: "infinity" }));
}

// Reorderable mounts a row once per key. Include only presence flags for
// optional views in the key, so text, colors and counts still update in place.
function rowLayout(w) {
  const notes = notesOf(w);
  return {
    pin: !!w?.pinned,
    agent: !!agentGlyph(w),
    coordinator: isCoordinatorRow(w),
    due: dueSince(w),
    bell: SETTINGS.compactAgentStatus && titleBell(w),
    badge: (w?.unread ?? 0) > 0 || decisionsOf(w) > 0,
    assignment: notes.orchestrated === "1" && !!notes.assignment,
  };
}

function renderEntries() {
  return flatEntries().map((e) => {
    if (e.kind !== "ws" || e.editField) return { ...e, key: e.id };
    const layout = rowLayout(workspaceById(e.wsId));
    const key = e.id + ":" + Object.values(layout).map(Number).join("");
    return { ...e, key, layout };
  });
}

function moveEntry(key, index, extra) {
  const entry = renderEntries().find((e) => e.key === key);
  if (entry) handleMove(entry.id, index, extra);
}

function workspaceRow(w, entry) {
  const layout = entry().layout;
  const sel = () => isSelected(w());
  const multiSel = () => isMultiSelected(w());
  const compact = SETTINGS.compactAgentStatus;
  const lead = () => leadingKind(w());
  // Personal: rows that need Grayson get a wash (the selection fill wins); a
  // row its agent highlighted gets the stronger orange one.
  const tinted = () => titleBell(w());
  const wash = () => (isHighlighted(w()) ? C.highlightTint : (tinted() ? C.needsInputTint : null));
  // Keep the same SwiftUI background on hover. A null fill makes the
  // host switch between clipping and drawing a background mid-scroll.
  const rowFill = () => sel() ? C.accent : (multiSel() ? C.multiSelect : (wash() ?? C.noWash));
  // Skip layout nodes for slots that the static settings disable.
  const spinnerSlot = compact ? null : SETTINGS.loadingSpinnerPosition;
  const badgeSlot = SETTINGS.notificationBadgePosition;
  const running = () => agentRunning(w());
  // A spinner on the same side takes the slot from the badge. Personal: the
  // badge also shows in compact mode, where the built-in hides it, so an
  // unread count stays visible at the trailing edge.
  const badge = (side, build) => {
    if (!layout.badge || badgeSlot !== side) return null;
    return spinnerSlot === side ? If(() => !running(), build) : build();
  };
  const fg = (selColor, color) => () => (sel() ? selColor : color);
  const sec = (selColor) => fg(selColor, C.secondary);
  // Where the title text starts, so the note lines under it start there too:
  // the pin, the compact status slot and the agent glyph, each with its gap,
  // then the title's own inset. (A leading badge or spinner, shown only with
  // compact status off, is not counted.)
  const titleIndent = () =>
    (w()?.pinned ? M.accessorySide + M.titleRowSpacing : 0)
    + (compact ? M.compactGlyphFontSize + M.compactGlyphTitleSpacing : 0)
    + (agentGlyph(w()) ? M.accessorySide + M.agentGlyphTitleSpacing : 0)
    + M.textFieldInset;

  // A lone close button can occupy the trailing slot without a stack.
  const close = Image("xmark").font(M.closeFontSize).weight("medium").color(sec(C.selected70))
    .frame({ width: M.closeSide, height: M.closeSide })
    .showOnHover()
    .onTap(() => endAndClose(w().id));
  const count = badge("trailing", () => unreadBadge(w).hideOnHover());
  const activity = spinnerSlot === "trailing" && If(running, () => spinner().hideOnHover());
  const trailing = count || activity
    ? ZStack({}, [count, activity, close].filter(Boolean)).frame({ width: M.closeSide, height: M.closeSide })
    : close;

  const titleLine = HStack({ spacing: 0 }, [
    // Leading slot: unread badge or agent spinner, then the gap to the title.
    badge("leading", () => Group([unreadBadge(w), Gap(M.titleRowSpacing)])),
    spinnerSlot === "leading" && If(running, () => Group([spinner(), Gap(M.titleRowSpacingSpinner)])),
    // Pinned workspace marker.
    layout.pin &&
      Image("pin.fill").font(M.accessoryFontSize).color(sec(C.selected80))
        .paddingTrailing(M.titleRowSpacing)
        .frame({ width: M.accessorySide + M.titleRowSpacing, height: M.accessorySide }),
    // Reserve the compact slot even when its glyph is invisible so titles align.
    // Personal: a still symbol while an agent works, a faint hollow dot for unseen
    // output (the built-in draws a pulsing dot and a blue dot).
    compact &&
      Image(() => (spinnerKind(lead()) ? "progress.indicator" : "circle"))
        .font(() => (spinnerKind(lead()) ? M.compactGlyphFontSize : M.unseenDotSize))
        .color(() => (sel() ? C.selected60 : (spinnerKind(lead()) ? C.secondary : C.unseenFaint)))
        .opacity(() => (lead() ? 1 : 0))
        .paddingTrailing(M.compactGlyphTitleSpacing)
        .frame({ width: M.compactGlyphFontSize + M.compactGlyphTitleSpacing, height: M.compactGlyphFontSize }),
    // Personal: the agent glyph (Codex or Claude), in its brand color.
    layout.agent &&
      Image(() => agentGlyph(w()) ?? "circle")
        .font(M.accessoryFontSize).weight("semibold")
        .color(() => (sel() ? C.selected80 : agentColor(w()) ?? C.secondary))
        .paddingTrailing(M.agentGlyphTitleSpacing)
        .frame({ width: M.accessorySide + M.agentGlyphTitleSpacing, height: M.accessorySide }),
    // The title keeps its natural width so the coordinator's wand and the bell
    // sit right after it; the spacer takes the rest of the line.
    Text(() => displayTitle(w()))
      .font(M.titleFontSize).weight("semibold")
      .color(fg(C.selected, C.primary))
      .lineLimit(1).truncation("tail")
      .paddingLeading(M.textFieldInset)
      .frame({ height: M.titleLineHeight }),
    layout.coordinator &&
      Image(COORDINATOR_GLYPH)
        .font(M.coordinatorGlyphFontSize).weight("semibold")
        .color(() => (sel() ? C.selected95 : ORCHESTRATOR_TEAL))
        .frame({ width: M.coordinatorGlyphSide, height: M.coordinatorGlyphSide })
        .marginLeading(M.bellTitleGap).layoutPriority(2),
    layout.bell &&
      Image(() => glyphSymbol("needsInput") ?? "bell.fill")
        .font(M.bellFontSize)
        .color(() => (sel() ? C.selected95 : C.needsInput))
        .frame({ width: M.compactGlyphFontSize, height: M.compactGlyphFontSize })
        .marginLeading(M.bellTitleGap).layoutPriority(2),
    Spacer({ minLength: 0 }),
    trailing.marginLeading(M.titleRowSpacing),
  ].filter(Boolean))
    // The built-in centers its badges, spinner, pin and close button on the
    // first line (SidebarWorkspaceRowCellView places each at firstLineCenter)
    // without letting them grow it, so the 16 pt accessories overhang the
    // 15 pt line instead of making the row taller.
    .frame({ maxWidth: "infinity", height: M.titleLineHeight });

  const assignment = () => {
    const notes = notesOf(w());
    return notes.orchestrated === "1" ? notes.assignment || "" : "";
  };
  const details = VStack({ spacing: 0 }, [
    titleLine,
    // Personal: the notes the Claude Code hooks set with cmux-sidebar-note,
    // drawn like the built-in's status pills (an 8 pt symbol and 10 pt text),
    // lined up with the title text. `last` falls back to the last prompt
    // time (latestAt) when no note has been set.
    // A due row is its title alone.
    layout.due ? null : ForEach({ items: () => noteLines(w()), key: (n) => n.key }, (n) =>
      HStack({ spacing: M.noteIconGap }, [
        // The note key fixes its icon for the lifetime of this row.
        n().icon && Image(n().icon).font(M.noteIconFontSize).weight("medium")
          .color(() => (sel() ? C.selected84 : (n()?.key === "highlight" ? C.decision : C.secondary)))
          .frame({ width: M.noteIconFontSize, height: M.noteIconFontSize }),
        Text(() => n()?.text ?? "").font(M.detailFontSize).color(sec(C.selected84))
          .lineLimit(1).truncation("tail"),
      ].filter(Boolean))
        .paddingTop(M.noteLineSpacing)
        .paddingLeading(titleIndent)
        .frame({ maxWidth: "infinity" })),
    SETTINGS.showWorkspaceDescription
      ? detailLine(() => w()?.description ?? "", { size: M.descriptionFontSize, color: sec(C.selected84), lines: 12 })
      : null,
    SETTINGS.iMessageMode
      ? detailLine(() => w()?.latestMessage ?? "", { size: M.subtitleFontSize, color: sec(C.selected80), lines: 2 })
      : null,
    SETTINGS.showSSH
      ? detailLine(() => (w()?.remote ? w().remote.target + "  " + (w().remote.connected ? "Connected" : w().remote.state) : ""),
          { size: M.detailFontSize, mono: true, color: sec(C.selected80), truncation: "middle" })
      : null,
    SETTINGS.showProgress
      ? If(() => !!w()?.progress, () => VStack({ spacing: 2 }, [
          ProgressView({ value: () => w()?.progress?.value ?? 0 }).frame({ maxWidth: "infinity" }),
          Text(() => w()?.progress?.label ?? "").font(M.smallFontSize).color(sec(C.selected60)).lineLimit(1),
        ]).paddingTop(M.detailSpacing))
      : null,
    SETTINGS.showBranchDirectory
      ? If(() => !!(w()?.branch || w()?.directory), () => HStack({ spacing: 0 }, [
          If(() => !!w()?.branch, () => Group([
            Image("arrow.triangle.branch").font(M.smallFontSize).color(sec(C.selected60))
              .frame({ width: M.branchIconSide, height: M.branchIconSide }),
            Gap(M.branchIconGap),
          ])),
          Text(() => {
            const x = w();
            if (!x) return "";
            const branch = x.branch ? x.branch + (x.dirty ? "*" : "") : "";
            const dir = homeShortened(x.directory);
            return branch && dir ? branch + " · " + dir : (branch || dir);
          }).font(M.detailFontSize).monospaced().color(sec(C.selected75)).lineLimit(1).truncation("tail"),
          Spacer({ minLength: 0 }),
        ]).paddingTop(M.detailSpacing))
      : null,
    SETTINGS.showPullRequests
      ? ForEach({ items: () => (w()?.prs ?? []), key: (pr) => pr.url ?? String(pr.number) }, (pr) =>
          HStack({ spacing: 4 }, [
            Image(() => (pr()?.status === "merged" ? "arrow.triangle.merge" : "arrow.triangle.pull"))
              .font(M.detailFontSize).color(sec(C.selected75)),
            Text(() => (pr()?.label ?? "PR") + " #" + (pr()?.number ?? "")).font(M.detailFontSize).weight("semibold").color(sec(C.selected75)),
            Text(() => pr()?.status ?? "").font(M.detailFontSize).weight("semibold").color(sec(C.selected75)),
            Spacer({ minLength: 0 }),
          ]).paddingTop(M.detailSpacing).cursor("pointer").onTap(() => pr()?.url && openURL(pr().url)))
      : null,
    SETTINGS.showPorts
      ? If(() => (w()?.ports ?? []).length > 0, () => HStack({ spacing: 4 }, [
          ForEach({ items: () => (w()?.ports ?? []), key: (p) => String(p) }, (p) =>
            Text(() => ":" + p()).font(M.detailFontSize).monospaced().color(sec(C.selected75))
              .cursor("pointer").onTap(() => openURL("http://localhost:" + p()))),
          Spacer({ minLength: 0 }),
        ]).paddingTop(M.detailSpacing))
      : null,
  ].filter(Boolean))
    // The rail occupies railInset + railWidth of the leading padding. The
    // built-in pulls a compact glyph 4 pt further in, flush with the rail;
    // here the glyph keeps railGlyphGap from it instead.
    .paddingLeading(compact ? M.railGlyphGap : M.rowPaddingLeading - M.railInset - M.railWidth)
    .paddingTrailing(M.rowPaddingTrailing)
    .paddingVertical(M.rowPaddingVertical)
    .frame({ maxWidth: "infinity" });

  // Left color rail: 3 pt wide, 3 pt in from the row's left edge, 5 pt short
  // of its top and bottom, in the brightened workspace color. The row HStack
  // is fixed to its ideal height so the rail's infinite max height resolves to
  // the row's height.
  const rail = RoundedRectangle({ cornerRadius: M.railCornerRadius })
    .fill(() => railColor(w()?.color) ?? "clear")
    .frame({ width: M.railWidth, maxHeight: "infinity" })
    .paddingVertical(M.railVerticalInset)
    .marginLeading(M.railInset);

  // Hover changes opacity. Only the ordinary row contributes height, so
  // the summary can cover its text without moving the next workspace.
  const row = HStack({ spacing: 0, alignment: "top" }, [rail, details]).fixedSize("vertical");
  if (layout.due) row.opacity(() => (sel() ? 1 : M.dueOpacity));
  // The renderer ignores .help, so a due row's date is a label shown on hover,
  // left of the close button.
  return (layout.due ? ZStack({ alignment: "trailing" }, [
    row,
    HStack({ spacing: 0 }, [
      Text("Last active " + dayAndClock(layout.due)).font(M.detailFontSize).color(C.usageText)
        .lineLimit(1).fixedSize("horizontal")
        .paddingHorizontal(M.dueTipPaddingHorizontal).paddingVertical(M.dueTipPaddingVertical)
        .background(C.dueTip).cornerRadius(M.dueTipCornerRadius),
      Gap(M.rowPaddingTrailing + M.closeSide + 2),
    ]).showOnHover(),
  ]) : layout.assignment ? ZStack({}, [
    row,
    VStack({ spacing: 0 }, [
      HStack({ spacing: 0 }, [
        // Give even a one-word tip enough opaque space to cover the notes.
        Rectangle().fill("clear").frame({
          width: 1,
          height: () => M.titleLineHeight + 8 + noteLines(w()).length * 15,
        }),
        Text(assignment).font(10.5).color("#F0F6F5")
          .lineLimit(() => noteLines(w()).length ? 3 : 2),
        Spacer({ minLength: 0 }),
      ]).paddingHorizontal(5).paddingVertical(2)
        .frame({ maxWidth: "infinity" })
        .background("#213637").cornerRadius(5).fixedSize("vertical"),
    ]).frame({ height: 0 })
      .paddingLeading(M.railInset + M.railWidth + 3)
      .paddingTrailing(M.rowPaddingTrailing + M.closeSide + 2)
      .showOnHover(),
  ]) : row)
    .cornerRadius(M.rowCornerRadius)
    .background(rowFill)
    .hoverBackground(rowFill)
    .marginLeading(() => (entry().groupId ? M.memberIndent : 0))
    .frame({ maxWidth: "infinity" })
    .block(() => (entry().groupId ? "h:" + entry().groupId : null))
    .dragSet(() => (multiSel() ? "multi" : null))
    .onTap((payload) => handleRowClick(w(), payload))
    .onDoubleTap(() => setEditing({ id: w().id, field: "title" }))
    .contextMenu(workspaceMenu(w, entry));
}

// In-place editor for a row's title or description, in the row's own box.
function workspaceEditRow(w, entry, field) {
  const isTitle = field === "title";
  return HStack({ spacing: 0 }, [
    TextField(() => (isTitle ? w()?.title : w()?.description) ?? "", {
      placeholder: isTitle ? "Workspace name" : "Workspace description",
      onSubmit: (t) => {
        const text = (t ?? "").trim();
        const wid = w()?.id;
        if (wid && isTitle) {
          if (text) {
            titleOverride.set(wid, { title: text, at: nowEpoch() });
            setTitleTick(titleTick() + 1);
            cmux("workspace.action", { action: "rename", workspace_id: wid, title: text });
          } else {
            cmux("workspace.action", { action: "clear_name", workspace_id: wid });
          }
        } else if (wid) {
          cmux("workspace.action", text
            ? { action: "set_description", workspace_id: wid, description: text }
            : { action: "clear_description", workspace_id: wid });
        }
        setEditing(null);
      },
      onCancel: () => setEditing(null),
    }).font(isTitle ? M.titleFontSize : M.descriptionFontSize).weight(isTitle ? "semibold" : "regular"),
  ])
    .paddingLeading(M.rowPaddingLeading)
    .paddingTrailing(M.rowPaddingTrailing)
    .paddingVertical(M.rowPaddingVertical)
    .cornerRadius(M.rowCornerRadius)
    .background(C.accent)
    .marginLeading(() => (entry().groupId ? M.memberIndent : 0))
    .frame({ maxWidth: "infinity" });
}

// --- group header -----------------------------------------------------------------------
function groupHeader(groupId) {
  const g = () => groupById(groupId) ?? { id: groupId, name: "", collapsed: false, pinned: false };
  const anchor = () => workspaceById(g().anchorId);
  const active = () => isSelected(anchor());
  const picking = () => !!pickerIn(groupId);
  const compact = SETTINGS.compactAgentStatus;
  const rolled = () => (compact ? groupKind(g()) : null);
  const glyphOn = () => rolled() !== null && glyphSymbol(rolled()) !== null;
  // Unread count of the anchor workspace; never shown in compact mode.
  const unreadOn = () => !compact && (anchor()?.unread ?? 0) > 0;
  const members = () => membersOf(groupId).map((w) => w.id);
  const forMembers = (fn) => () => { for (const wid of members()) fn(wid); };

  return HStack({ spacing: 0 }, [
    If(() => !!g().pinned, () => Group([
      Image("pin.fill").font(M.headerPinFontSize).weight("semibold").color(C.secondary)
        .frame({ width: M.headerIconFrame, height: M.headerIconFrame }),
      Gap(4),
    ])),
    Image(() => (isCollapsed(g()) ? "chevron.right" : "chevron.down"))
      .font(M.headerChevronFontSize).weight("semibold").color(C.secondary)
      .frame({ width: M.headerChevronFrame, height: M.headerChevronFrame })
      .onTap(() => toggleCollapse(g())),
    Gap(4),
    Image(() => g().icon ?? "folder.fill")
      .font(M.headerIconGlyphSize).weight("semibold")
      .color(() => g().color ?? C.secondary)
      .frame({ width: M.headerIconFrame, height: M.headerIconFrame }),
    Gap(6),
    Text(() => g().name)
      .font(M.headerNameFontSize).weight("semibold")
      .color(C.primary).opacity(() => (active() || picking() ? 1 : 0.9))
      .lineLimit(1).truncation("tail")
      .paddingLeading(M.textFieldInset),
    // Anchor unread count: a capsule, 5 pt / 1 pt padding, 10 pt semibold.
    If(unreadOn, () => Group([
      Gap(6),
      Text(() => String(anchor()?.unread ?? ""))
        .font(M.headerUnreadFontSize).weight("semibold").color(C.selected)
        .paddingHorizontal(M.headerUnreadPadH)
        .paddingVertical(M.headerUnreadPadV)
        .background(SETTINGS.notificationBadgeColorHex ?? C.accent)
        .cornerRadius(8),
    ])),
    // Compact mode: the rolled-up status glyph in the badge's place.
    If(glyphOn, () => Group([
      Gap(6),
      Image(() => glyphSymbol(rolled() ?? "idle") ?? "circle")
        .font(() => glyphSize(rolled() ?? "idle"))
        .color(() => glyphColor(rolled(), false))
        .frame({ width: M.headerIconFontSize, height: M.headerIconFontSize }),
    ])),
    pickerField(groupId),
    If(() => !picking(), () => Spacer({ minLength: 4 })), // the field fills the width itself
    // Turned 45 degrees, the + is the open picker's close mark.
    Image("plus").font(M.headerPlusFontSize).weight("medium").color(C.secondary)
      .rotation(() => (picking() ? 45 : 0))
      .frame({ width: M.headerPlusFrame, height: M.headerPlusFrame })
      .help("New chat in group")
      .showOnHover(() => !picking())
      .onTap(() => plusTapped(g())),
  ])
    .paddingTrailing(M.headerPlusPaddingTrailing)
    .cornerRadius(() => (picking() ? M.rowCornerRadius : M.headerCornerRadius))
    .background(() => (active() || picking() ? C.headerActive : C.noWash))
    .hoverBackground(() => (active() || picking() ? C.headerActive : C.noWash))
    .frame({ maxWidth: "infinity" })
    .fixed()
    .block("h:" + groupId)
    .onTap(() => { clearMultiSelect(); toggleCollapse(g()); })
    .contextMenu([
      Button("New Workspace in Group", () => cmux("workspace.group.new_workspace", { group_id: groupId })),
      Divider(),
      Button("Rename Group…", () => setEditing({ id: "h:" + groupId, field: "group" })),
      Button(() => (g().pinned ? "Unpin Group" : "Pin Group"), () =>
        cmux(g().pinned ? "workspace.group.unpin" : "workspace.group.pin", { group_id: groupId })),
      Divider(),
      Button("Mark Group as Read", () => anchor() && cmux("workspace.action", { action: "mark_read", workspace_id: anchor().id })),
      Button("Mark Group as Unread", () => anchor() && cmux("workspace.action", { action: "mark_unread", workspace_id: anchor().id })),
      Button("Clear Latest Notifications", () => anchor() && cmux("notification.clear", { workspace_id: anchor().id })),
      Divider(),
      Button("Mark All Workspaces in Group as Read", forMembers((wid) => cmux("workspace.action", { action: "mark_read", workspace_id: wid }))),
      Button("Mark All Workspaces in Group as Unread", forMembers((wid) => cmux("workspace.action", { action: "mark_unread", workspace_id: wid }))),
      Divider(),
      Button("Ungroup Workspaces", () => cmux("workspace.group.ungroup", { group_id: groupId })),
      // Delete Group is left out. The built-in asks for confirmation and then
      // closes the group's workspaces; a sidebar has no confirmation dialog,
      // and workspace.group.delete closes workspaces only for a JSON boolean
      // close_workspaces, which the sidebar's string-only cmux() params
      // cannot carry (without it the verb just ungroups).
    ]);
}

// Same geometry as groupHeader, with the name editable.
function groupEditRow(groupId) {
  const g = () => groupById(groupId);
  return HStack({ spacing: 0 }, [
    Image(() => (isCollapsed(g()) ? "chevron.right" : "chevron.down"))
      .font(M.headerChevronFontSize).weight("semibold").color(C.secondary)
      .frame({ width: M.headerChevronFrame, height: M.headerChevronFrame }),
    Gap(4),
    Image(() => g()?.icon ?? "folder.fill")
      .font(M.headerIconGlyphSize).weight("semibold").color(() => g()?.color ?? C.secondary)
      .frame({ width: M.headerIconFrame, height: M.headerIconFrame }),
    Gap(6),
    TextField(() => g()?.name ?? "", {
      placeholder: "Group name",
      onSubmit: (t) => {
        const name = (t ?? "").trim();
        if (name) cmux("workspace.group.rename", { group_id: groupId, name });
        setEditing(null);
      },
      onCancel: () => setEditing(null),
    }).font(M.headerNameFontSize).weight("semibold"),
  ])
    .paddingTrailing(M.headerPaddingTrailing)
    .paddingVertical(M.headerPaddingVertical)
    .cornerRadius(M.headerCornerRadius)
    .background(C.headerActive)
    .frame({ maxWidth: "infinity", minHeight: 26 })
    .fixed();
}

// --- widgets (personal) -----------------------------------------------------------------
// State from outside cmux. A custom sidebar cannot run processes or read files,
// and its data context carries only cmux's own state, so cmux-sidebar-build (in
// Grayson's dotfiles) works the state out every minute and `cmux-sidebar
// publish` (skill/scripts) hands it over. `cmux-sidebar build` does both on
// other Macs, with only the parts about chats. Run from the repo directly, the line stays
// null and the widget band is hidden. filterCmd, dismiss, close and groupChat
// go on a command line as they are, so each can be a path or a path and a
// subcommand. Shape:
//   { fullScreen: true|false|null,
//     gate: "<path to sandbroker-gate>",
//     groupChat: "<path to claude-group-chat>",
//     closed: { "<group name>": [{ n: name, r: record, at }] },
//     dismiss: "<path to cmux-sidebar-dismiss>",
//     account: { label, weeklyPct, combinedPct, counted, last,
//                refill: { pct, at } | null, fablePct, pace,
//                trend: { dry, outAt, emptyAt } | null,
//                fiveHour: { pct, glyph, hot } | null } | null,
//     codex: { weeklyPct, reset, pace, fiveHour: { pct, glyph, hot } | null, hot,
//              trend: { dry, outAt, emptyAt } | null } | null,
//     forecast: { runsOut, date, todayRate, keepRate, keepPct } | null,
//     balance: { verdict: "offload"|"prefer-codex"|"throttle"|"balanced"|"unknown",
//                takes: "claude"|"codex"|null, codexEmpty, codexReset, claudeEmpty },
//     vaults: [{ name, state: "open"|"locked"|"unlocked"|"down"|"unknown", until }] }
// `closed` is each group's closed chats that can be resumed, latest first, at
// most 20: `n` is the name to show, `r` what `claude-group-chat --resume` takes
// and `at` the epoch second of the last activity.
// `account` is the Claude side, from claude-swap's files. An account counts
// while claude-swap still fetches its usage without error (its last fetch
// under an hour old). label is the signed-in account's short label, unique
// among its accounts ("g*@g*.com"), and weeklyPct its 7-day percent;
// combinedPct is the 7-day percent over the counted accounts, last whether no
// other counted account is below the switch lines, refill the soonest reset
// of a counted account with usage (the points that account gets back and
// "7 PM" today or "Dec 24"), fablePct the Fable weekly percent averaged over
// them (100 for one at its overall weekly line), pace the points an hour over the last 24 hours, and trend whether
// that pace runs them dry before their last reset even with resets refilling
// them (null under an hour of history). A percent is null when cswap has no
// reading.
// `codex` is Codex's usage from the newest rate_limits reading in its session
// logs: its weekly percent, that window's reset date ("Dec 25"), hot from 90%
// or once Codex says a limit was reached, its 24-hour pace, and trend: the
// date its room runs out at that pace working alone (emptyAt) and dry when
// that comes before the reset. Null when no Codex session has a reading.
// `forecast` is the pooled forecast with work balanced between the two: both
// sides' banks drained at both paces together. runsOut when that runs dry
// before the resets, on `date`; todayRate is the combined pace and keepRate
// the fastest that lasts, keepPct the one as a share of the other (at most
// 100). `balance.takes` is the side new work goes to.
// One vault entry per vault `sandbroker locks` lists, in its order. "open" is
// a vault with no unlock gate. `until` is the epoch second an unlock expires.
const WIDGET_STATE = null; // @widget-state

// A changed file makes cmux drop the whole scene and build it again, which
// freezes its main thread for most of a second. So the line above holds the
// state of the last time this file was written, and changes after that arrive
// as live data, in the progress label of a group's header workspace:
//   state:<epoch second of the change>:<the state's JSON, partly percent-encoded>
// `cmux-sidebar publish` writes both. The latest counts: two labels are left
// when the state moved to another workspace, and the file is written again,
// with its own `at`, when a build could not reach cmux. With no label, or a
// broken one, the last good state stays. Each key is a signal of its own, so a change re-runs
// only what reads that key.
const LIVE_STATE = /^state:(\d+):/;
const widgetSlots = new Map(); // key -> { text, read, write }

function widgetSlot(key) {
  if (!widgetSlots.has(key)) {
    const [read, write] = signal(undefined);
    widgetSlots.set(key, { text: undefined, read, write });
  }
  return widgetSlots.get(key);
}

function takeWidgetState(state) {
  for (const key of new Set([...widgetSlots.keys(), ...Object.keys(state ?? {})])) {
    const slot = widgetSlot(key);
    const text = JSON.stringify(state?.[key]);
    if (text === slot.text) continue;
    slot.text = text;
    slot.write(state?.[key]);
  }
}

const widget = (key) => widgetSlot(key).read();

const liveLabel = computed(() => {
  let label = "", latest = (WIDGET_STATE?.at ?? 0) - 1;
  for (const w of data.workspaces() ?? []) {
    const at = Number(LIVE_STATE.exec(w.progress?.label ?? "")?.[1] ?? -1);
    if (at > latest) [label, latest] = [w.progress.label, at];
  }
  return label;
});

takeWidgetState(WIDGET_STATE);
computed(() => {
  const label = liveLabel();
  if (!label) return;
  try {
    takeWidgetState(JSON.parse(decodeURIComponent(label.replace(LIVE_STATE, ""))));
  } catch (e) {
    log("widget state not read: " + e);
  }
});

// Minutes a tap unlocks a vault for (sandbroker allows 1 to 480).
const UNLOCK_MINUTES = 480;
// An unlocked vault's expiry time turns amber, then red, as it nears.
const EXPIRY_AMBER_MINUTES = 60;
const EXPIRY_RED_MINUTES = 15;

const nowEpoch = () => data.clock()?.epoch ?? Math.floor(Date.now() / 1000);

// The effective state: an unlock past its `until` reads as locked without
// waiting for the next build.
function vaultState(v) {
  if (v.state === "unlocked" && v.until && v.until <= nowEpoch()) return "locked";
  return v.state;
}

// Short local 12-hour clock time of an epoch second, e.g. "4:12p".
function expiryTime(epoch) {
  const d = new Date(epoch * 1000);
  const h = d.getHours();
  return ((h + 11) % 12 + 1) + ":" + String(d.getMinutes()).padStart(2, "0") + (h < 12 ? "a" : "p");
}

function vaultColor(v) {
  switch (vaultState(v)) {
    case "unlocked": {
      const left = ((v.until ?? 0) - nowEpoch()) / 60;
      if (left < EXPIRY_RED_MINUTES) return C.error;
      if (left < EXPIRY_AMBER_MINUTES) return C.needsInput;
      return C.primary;
    }
    case "open":
    case "locked":
      return C.secondary;
    default: // daemon down or an answer this file does not know
      return C.error;
  }
}

const VAULT_SYMBOL = {
  open: "lock.open",
  unlocked: "lock.open.fill",
  locked: "lock.fill",
};

// Opens a focused workspace running sandbroker-gate, which runs the sudo
// command (Grayson types his password there), rebuilds this file so the
// indicator updates, and closes the workspace on success.
function runGate(action, vault) {
  if (!widget("gate")) return;
  const minutes = action === "unlock" ? " " + UNLOCK_MINUTES : "";
  cmux("workspace.create", {
    title: (action === "unlock" ? "Unlock " : "Lock ") + vault,
    initial_command: widget("gate") + " " + action + " " + vault + minutes,
    focus: true,
  });
}

// Personal: starts a new chat at the end of a group: cmux makes the workspace
// there, focused, and its terminal runs claude-group-chat, which starts the chat
// under dtach and attaches to it. Run from the repo directly (no widget state),
// it makes a plain workspace in the group, as the built-in does. The header's
// "+" gets here through plusTapped; a click on the header itself collapses or
// expands the group, like its chevron.
function newGroupChat(group) {
  if (!group) return;
  if (!widget("groupChat")) { cmux("workspace.group.new_workspace", { group_id: group.id }); return; }
  cmux("workspace.create", {
    group_id: group.id,
    group_placement: "end",
    initial_command: widget("groupChat") + " '" + group.name.replace(/'/g, "") + "'",
    focus: true,
  });
}

// --- new-chat picker (personal) -------------------------------------------------------
// The "+" on a group header opens a panel under it: "New chat", then the
// group's closed chats, which resume. The header holds a filter field; with text
// in it the panel lists open chats too, which are jumped to. A group with no
// closed chats, or a file with no widget state, starts a new chat at once.
//
// How the field ends decides most of this. cmux sends the same `submit` for
// Return and for focus loss, and before it delivers any click in the sidebar it
// takes the focus from the field (JSSidebarEngine.eventSink), so a click arrives
// as `submit`, then `tap`, in one call stack. Acting on the submit would act
// twice, and closing the panel on it would remove the clicked row's handler
// before its tap. So a submit only sets `fieldEnd`, and settleField acts on it in
// a later turn unless a click got there first (setPicker clears it): with text it
// picks the first match, without it closes the panel.
//
// A reload of this file (it was edited or updated) starts the picker closed.
// cmux drops the old field then, and a dropped field also sends
// `submit`, to the new run of this file, where nothing handles it.
const PICKER_KEY = "p:";
const PICKER_ROWS = 6;
// The search over every chat (searchBar) is a picker too, with this for its group.
const SEARCH = "search";
let picker = null; // { groupId, seq, query, rows, all }
let pickerSeq = 0;
let fieldEnd = null; // the text the field ended with, not acted on yet
let pickedAt = 0;
const [pickerTick, setPickerTick] = signal(0);

function setPicker(next) {
  fieldEnd = null;
  picker = next ? { ...next, seq: ++pickerSeq } : null;
  setPickerTick(pickerTick() + 1);
}

function pickerIn(groupId) {
  pickerTick();
  return picker && picker.groupId === groupId ? picker : null;
}

// Closed chats just resumed, and when: the state leaves them out a build later.
const RESUME_SECONDS = 120;
const resumed = new Map(); // ref -> { at }
const isResumed = (ref) => resumed.has(ref) && !lapsed(resumed.get(ref), RESUME_SECONDS);
const closedChats = (g) => (widget("closed")?.[g?.name] ?? []).filter((c) => !isResumed(c.r));

// The group's name as chat names start with it ("app-feature").
const groupPrefix = (g) => (g?.name ?? "").toLowerCase().replace(/ /g, "-") + "-";

// Where `q` is in a chat's name: 0 at its start (the group's prefix aside), 1 at
// the start of a word, 2 inside one, -1 nowhere.
function nameRank(g, name, q) {
  const n = name.toLowerCase();
  const at = n.indexOf(q);
  if (at < 0) return -1;
  const own = n.startsWith(groupPrefix(g)) ? n.slice(groupPrefix(g).length) : n;
  return own.startsWith(q) ? 0 : (at === 0 || /[-. ]/.test(n[at - 1]) ? 1 : 2);
}

const closedItems = (g) => closedChats(g).map((c) => ({ name: c.n, ref: c.r, at: c.at, groupId: g.id }));
const openItem = (w) => ({ name: w.title ?? "", wsId: w.id, groupId: w.group ?? null });
const ranked = (items, rank) => items.map((c) => ({ ...c, rank: rank(c) }))
  .filter((c) => c.rank >= 0).sort((a, b) => a.rank - b.rank);

// What the panel lists: closed chats, or with a query every chat of the group
// whose name contains it, those where it starts the name or a word first.
function pickerMatches(g, query) {
  const q = query.trim().toLowerCase();
  if (!q) return closedItems(g);
  const open = membersOf(g.id).filter((w) => w.id !== g.anchorId).map(openItem);
  return ranked([...open, ...closedItems(g)], (c) => nameRank(g, c.name, q));
}

// What the search lists: every chat, open or closed and in a group or not, that
// has each typed word in its name or its group's. Names come before groups, and
// open chats before closed ones.
function searchMatches(query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const open = visibleWorkspaces().filter((w) => !isAnchor(w)).map(openItem);
  const closed = (data.groups() ?? []).flatMap(closedItems);
  return ranked([...open, ...closed], (c) => {
    const g = groupById(c.groupId);
    const inGroup = (word) => (g?.name ?? "").toLowerCase().includes(word);
    const ranks = words.map((word) => {
      const r = nameRank(g, c.name, word);
      return r < 0 && inGroup(word) ? 3 : r;
    });
    return ranks.includes(-1) ? -1 : Math.max(...ranks);
  });
}

// What the open field finds: its group's chats, or every chat.
const matchesFor = (p) => {
  if (p.groupId === SEARCH) return searchMatches(p.query);
  const g = groupById(p.groupId);
  return g ? pickerMatches(g, p.query) : [];
};

function plusTapped(g) {
  if (picker?.groupId === g.id) setPicker(null);
  else if (closedChats(g).length === 0) newGroupChat(g);
  else setPicker({ groupId: g.id, query: "", rows: Math.min(PICKER_ROWS, closedChats(g).length), all: false });
}

function pickChat(chat) {
  setPicker(null);
  const w = chat.wsId && workspaceById(chat.wsId);
  const g = groupById(chat.groupId);
  if (w) handleRowClick(w, null);
  else if (chat.ref && g) resumeChat(g, chat.ref);
}

// Resumes a closed chat at the end of its group, the way newGroupChat starts one.
function resumeChat(g, ref) {
  if (isResumed(ref)) return;
  resumed.set(ref, { at: nowEpoch() });
  const quoted = (s) => "'" + s.replace(/'/g, "") + "'";
  cmux("workspace.create", {
    group_id: g.id,
    group_placement: "end",
    initial_command: widget("groupChat") + " --resume " + quoted(ref) + " " + quoted(g.name),
    focus: true,
  });
}

function fieldEnded(text) {
  fieldEnd = text ?? "";
  nextTurn(settleField);
}

function settleField() {
  if (fieldEnd === null) return;
  const text = fieldEnd;
  fieldEnd = null;
  const first = text.trim() ? matchesFor({ ...picker, query: text })[0] : null;
  if (first) pickChat(first);
  else setPicker(null);
}

// A sidebar has no timers, and promise jobs run before cmux delivers the click
// that ended the field. A WebAssembly compile (here of an empty module) settles
// from the run loop, after it. Should that ever be missing, the clock's next
// tick, up to a second later, settles the field.
function nextTurn(fn) {
  try {
    WebAssembly.compile(new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0])).then(fn, fn);
  } catch (e) {
    // No WebAssembly: left to the clock.
  }
}
computed(() => { data.clock(); settleField(); });

// Every click and drop goes through here. One that leaves the picker as it was
// is on something else, a chat row say: it does its own work and the picker
// closes, whatever its field held. A second click right after a pick is a
// double-click's, on whatever row has slid under the pointer.
const DOUBLE_CLICK_MS = 400;
const deliver = globalThis.__dispatch;
globalThis.__dispatch = (nodeId, event, json) => {
  if (!["tap", "doubletap", "move"].includes(event)) { deliver(nodeId, event, json); return; }
  if (Date.now() - pickedAt < DOUBLE_CLICK_MS) return;
  const before = picker;
  deliver(nodeId, event, json);
  if (picker && picker === before) setPicker(null);
};

const picked = (act) => () => { pickedAt = Date.now(); act(); };

// "now", "12m", "3h", "Yesterday", "Sun", "Dec 12".
function shortAge(epoch) {
  const minutes = Math.floor((nowEpoch() - epoch) / 60);
  if (minutes < 60) return minutes < 1 ? "now" : minutes + "m";
  const midnight = new Date(nowEpoch() * 1000).setHours(0, 0, 0, 0) / 1000;
  if (epoch >= midnight) return Math.floor(minutes / 60) + "h";
  const d = new Date(epoch * 1000);
  const days = Math.round((midnight - new Date(d).setHours(0, 0, 0, 0) / 1000) / 86400);
  if (days === 1) return "Yesterday";
  return days < 7 ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()] : dayAndClock(epoch).split(",")[0];
}

// The filter field, in the header after the group's name. cmux gives it the
// keyboard only if the click that opened the picker created it, and its text
// cannot be set once it is up, so it is keyed by the picker's seq: "older" puts
// up a new one, with the text so far, to get the focus back.
function pickerField(groupId) {
  return ForEach({ items: () => [pickerIn(groupId)].filter(Boolean).map((p) => p.seq), key: String }, () =>
    HStack({ spacing: 0 }, [
      Gap(groupId === SEARCH ? M.searchLeading : M.pickerFieldGap),
      Image("magnifyingglass").font(M.pickerSearchFontSize).weight("medium").color(C.secondary),
      Gap(M.pickerSearchGap),
      TextField(picker.query, {
        placeholder: "Find a chat",
        onEdit: (t) => {
          picker = { ...picker, query: t ?? "" };
          setPickerTick(pickerTick() + 1);
        },
        onSubmit: fieldEnded,
        onCancel: () => setPicker(null),
      }).font(M.pickerFieldFontSize).frame({ maxWidth: "infinity" }),
    ]));
}

// One row of the panel. `lit` marks the chat Return picks: filled until the
// pointer enters the panel, whose hover then lights rows one at a time.
function pickerRow(content, onTap, lit) {
  const row = HStack({ spacing: 0 }, [
    // The host draws a background before it applies a frame's height, so the
    // height is on a stack inside.
    HStack({ spacing: 0 }, content).frame({ maxWidth: "infinity", height: M.pickerRowHeight }),
  ])
    .cornerRadius(M.filterTabCornerRadius)
    .background(C.noWash)
    .hoverBackground(C.filterTab)
    .frame({ maxWidth: "infinity" })
    .onTap(onTap);
  if (!lit) return row;
  return ZStack({}, [
    If(lit, () => RoundedRectangle({ cornerRadius: M.filterTabCornerRadius }).fill(C.filterTab)
      .frame({ maxWidth: "infinity", height: M.pickerRowHeight }).hideOnHover()),
    row,
  ]);
}

const itemKey = (c) => c?.wsId ?? c?.ref;

// One chat: its name, the group's prefix in it dimmed, then "Open" or its age.
// One whose name does not start with its group's has the group after it, in the search.
function chatRow(item, lit, leading, withGroup = false) {
  const g = () => groupById(item()?.groupId);
  const prefixed = () => !!g() && (item()?.name ?? "").toLowerCase().startsWith(groupPrefix(g()));
  const cut = () => (prefixed() ? groupPrefix(g()).length : 0);
  const labelled = () => !!g() && !prefixed() && (item()?.name ?? "").toLowerCase() !== groupPrefix(g()).slice(0, -1);
  return pickerRow([
    Gap(leading),
    If(prefixed, () => Text(() => (item()?.name ?? "").slice(0, cut()))
      .font(M.pickerFontSize).color(C.secondary).lineLimit(1).fixedSize("horizontal")),
    Text(() => (item()?.name ?? "").slice(cut()))
      .font(M.pickerFontSize).weight("medium").color(C.pickerName).lineLimit(1).truncation("tail"),
    // Below the name's priority, so the group is cut first where both do not fit.
    // Straight in the stack: inside a Group or If, the wrapper's own priority wins.
    withGroup && Text(() => (labelled() ? g().name : ""))
      .font(M.pickerAgeFontSize).color(C.secondary).lineLimit(1).truncation("tail")
      .paddingLeading(() => (labelled() ? M.pickerAgeGap : 0)).layoutPriority(0.5),
    Spacer({ minLength: M.pickerAgeGap }),
    item().wsId
      ? HStack({ spacing: 0 }, [
        Text("Open").font(M.pickerPillFontSize).weight("semibold").color(C.primary)
          .lineLimit(1).fixedSize("horizontal").frame({ height: M.pickerPillHeight }),
      ]).paddingHorizontal(M.pickerPillPaddingHorizontal)
        .background(C.pickerPill).cornerRadius(M.pickerPillCornerRadius).layoutPriority(2)
      : Text(() => shortAge(item()?.at ?? 0)).font(M.pickerAgeFontSize).color(C.secondary)
        .lineLimit(1).fixedSize("horizontal").layoutPriority(2),
    If(lit, () => Group([
      Gap(M.pickerReturnGap),
      Image("return").font(M.pickerReturnFontSize).weight("medium").color(C.secondary)
        .frame({ width: M.pickerReturnFrame, height: M.pickerReturnFrame }),
    ])),
    Gap(M.pickerRowPaddingTrailing),
  ].filter(Boolean), picked(() => pickChat(item())), lit);
}

function moreRow(label, leading) {
  return pickerRow([
    Gap(leading),
    Text(label).font(M.pickerSmallFontSize).color(C.secondary).lineLimit(1),
    Gap(M.pickerMoreGap),
    Image("chevron.down").font(M.pickerMoreFontSize).weight("semibold").color(C.secondary),
    Spacer({ minLength: 0 }),
  ], () => setPicker({ ...picker, all: true }));
}

function noMatchRow(leading) {
  return HStack({ spacing: 0 }, [
    Gap(leading),
    Text("No chats match").font(M.pickerSmallFontSize).color(C.secondary).lineLimit(1),
    Spacer({ minLength: 0 }),
  ]).frame({ maxWidth: "infinity", height: M.pickerRowHeight });
}

function pickerPanel(groupId) {
  const g = () => groupById(groupId);
  // The last open state, so the panel folds away with what it showed.
  let last = picker;
  const p = () => (last = pickerIn(groupId) ?? last);
  const matches = () => (g() ? pickerMatches(g(), p().query) : []);
  // Every match when they fit PICKER_ROWS, else one fewer and "N older".
  const shown = () => {
    const all = matches();
    return p().all || all.length <= PICKER_ROWS ? all : all.slice(0, PICKER_ROWS - 1);
  };
  const hidden = () => matches().length - shown().length;
  const filtering = () => p().query.trim() !== "";
  // Filtering never makes the panel shorter than it opened.
  const lines = () => Math.max(p().rows, shown().length + (hidden() > 0 ? 1 : 0));

  const newChat = pickerRow([
    Gap(M.pickerPlusLeading),
    Image("plus").font(M.headerPlusFontSize).weight("medium").color(C.primary)
      .frame({ width: M.pickerPlusFrame, height: M.pickerPlusFrame }),
    Gap(M.pickerTextLeading - M.pickerPlusLeading - M.pickerPlusFrame),
    Text("New chat").font(M.pickerFontSize).weight("semibold").color(C.primary).lineLimit(1),
    Spacer({ minLength: 0 }),
  ], picked(() => { setPicker(null); newGroupChat(g()); }));

  return VStack({ spacing: 0 }, [
    newChat,
    HStack({ spacing: 0 }, [Rectangle().fill(C.pickerDivider).frame({ maxWidth: "infinity", height: 1 })])
      .paddingVertical(M.pickerDividerPaddingVertical)
      .paddingHorizontal(M.pickerDividerPaddingHorizontal),
    VStack({ spacing: 0 }, [
      ForEach({ items: shown, key: itemKey }, (item) =>
        chatRow(item, () => filtering() && itemKey(shown()[0]) === itemKey(item()), M.pickerTextLeading)),
      If(() => hidden() > 0, () => moreRow(() => hidden() + (filtering() ? " more" : " older"), M.pickerTextLeading)),
      If(() => shown().length === 0, () => noMatchRow(M.pickerTextLeading)),
      Spacer({ minLength: 0 }),
    ]).frame(() => ({ maxWidth: "infinity", height: lines() * M.pickerRowHeight })),
  ])
    .padding(M.filterPadding)
    .cornerRadius(M.filterCornerRadius)
    // The same fill on hover: it is there to track the pointer (pickerRow's `lit`).
    .background(C.filterTrack)
    .hoverBackground(C.filterTrack)
    .frame({ maxWidth: "infinity" })
    .fixed()
    .block("h:" + groupId);
}

// One vault: lock glyph, name, and the expiry time while unlocked. A tap
// locks an unlocked vault and unlocks a locked one; a vault with no gate
// (open) shows only its name and does nothing.
function vaultWidget(v) {
  const st = () => vaultState(v);
  const gated = v.state !== "open";
  const label = () => {
    switch (st()) {
      case "unlocked": return expiryTime(v.until);
      case "locked": case "open": return "";
      default: return st();
    }
  };
  const widget = HStack({ spacing: 0 }, [
    Image(() => VAULT_SYMBOL[st()] ?? "exclamationmark.lock.fill")
      .font(M.widgetIconFontSize).color(() => vaultColor(v))
      .frame({ width: M.widgetIconSide, height: M.widgetIconSide }),
    Gap(M.widgetIconGap),
    // One line, never wrapped: a long name truncates, the time keeps its
    // natural width.
    Text(v.name).font(M.widgetFontSize).weight("semibold").color(C.secondary)
      .lineLimit(1).truncation("tail"),
    If(() => label() !== "", () => Group([
      Gap(M.widgetIconGap),
      Text(label).font(M.widgetFontSize).monospaced().color(() => vaultColor(v))
        .lineLimit(1).fixedSize("horizontal"),
    ])),
    Spacer({ minLength: 0 }),
  ]).frame({ maxWidth: "infinity", height: M.widgetLineHeight });
  if (!gated) return widget;
  return widget
    .cursor("pointer")
    .onTap(() => runGate(st() === "unlocked" ? "lock" : "unlock", v.name))
    .contextMenu([
      Button("Unlock " + v.name + " for " + UNLOCK_MINUTES + " min", () => runGate("unlock", v.name)),
      Button("Lock " + v.name, () => runGate("lock", v.name)),
    ]);
}

// Fixed vertical gap, for a tile line whose spacing differs from the rest.
function VGap(height) {
  return Rectangle().fill("clear").frame({ width: 1, height });
}

// Split only the partially filled tenth into single percentages. The four
// bars share the scrolling view with the workspaces, so keeping each fill
// to at most 19 rectangles saves layout work on every scroll.
function usageBar(pct, color, height) {
  const percent = Math.round(Math.max(0, Math.min(100, pct ?? 0)));
  const cell = (filled) => Rectangle().fill(filled ? color : "clear").frame({ maxWidth: "infinity", height });
  const tenth = (i) => {
    const remaining = percent - i * 10;
    if (remaining <= 0 || remaining >= 10) return cell(remaining > 0);
    return HStack({ spacing: 0 }, Array.from({ length: 10 }, (_, j) => cell(j < remaining)))
      .frame({ maxWidth: "infinity", height });
  };
  return ZStack({ alignment: "leading" }, [
    RoundedRectangle({ cornerRadius: height / 2 }).fill(C.usageTrack)
      .frame({ maxWidth: "infinity", height }),
    percent === 0 ? null : HStack({ spacing: 0 }, Array.from({ length: 10 }, (_, i) => tenth(i)))
      .cornerRadius(height / 2),
  ].filter(Boolean)).frame({ maxWidth: "infinity", height });
}

// One shaded tile: the lines stacked with usageTileLineGap between them (a
// number in `lines` is a gap of its own instead), on a 4% shade or the given
// wash with a 1 pt edge. The host already insets the band 6 pt from the
// sidebar's leading edge, where the rows start too.
function usageTile(lines, wash) {
  const items = [];
  let gap = null;
  for (const line of lines.filter((l) => l != null)) {
    if (typeof line === "number") { gap = line; continue; }
    if (items.length > 0) items.push(VGap(gap ?? M.usageTileLineGap));
    items.push(line);
    gap = null;
  }
  const tile = VStack({ spacing: 0, alignment: "leading" }, items)
    .paddingVertical(M.usageTilePaddingVertical)
    .paddingHorizontal(M.usageTilePaddingHorizontal)
    .frame({ maxWidth: "infinity", alignment: "leading" })
    .cornerRadius(M.rowCornerRadius)
    .background(wash?.fill ?? C.usageTile);
  return wash?.edge ? tile.borderColor(wash.edge).borderWidth(M.usageTileBorder) : tile;
}

// A line of text runs, each { text, color, weight }, joined by a dim " · "
// unless a run has `glue` (one phrase in two colors), on one line. Runs
// truncate rather than hold their full width: a text at its natural width
// widened the whole sidebar's content past a narrow sidebar's edge.
function usageLine(runs, size, indent) {
  const parts = runs.filter((r) => r && r.text);
  return HStack({ spacing: 0 }, [
    indent ? Gap(indent) : null,
    ...parts.flatMap((r, i) => [
      i === 0 || r.glue ? null : Text(" \u00b7 ").font(size).color(C.usageFaint).lineLimit(1).fixedSize("horizontal"),
      Text(r.text).font(size).weight(r.weight ?? "regular").color(r.color ?? C.usageFaint)
        .lineLimit(1).truncation("tail"),
    ]).filter(Boolean),
    Spacer({ minLength: 0 }),
  ].filter(Boolean)).frame({ maxWidth: "infinity", height: lineHeight(size) });
}

// The line box of SF Pro at `size`, as tall as the mockup's CSS draws it
// (about 1.15 em, measured); SwiftUI's own Text frame is a point or two
// taller, which added up to 2 pt per tile.
const lineHeight = (size) => Math.round(size * 1.15 * 2) / 2;

// The forecast tile: when Claude and Codex run out together with work
// balanced between them (the build's pooled forecast at both 24-hour paces).
// When that comes before the resets, the tile is washed red: "Both run out
// Dec 22", the share of today's pace that would last, and a bar filled to
// that share with a red tick at its end for today's pace; under it the two
// rates. When it lasts, the tile is the plain shade and the bar shows today's
// pace as a share of the fastest pace that lasts.
function forecastTile(f) {
  const out = f.runsOut;
  const head = out
    ? HStack({ spacing: 0 }, [
      Text("Both run out ").font(M.usageForecastFontSize).weight("semibold").color(C.usageText).lineLimit(1).truncation("tail"),
      Text(f.date ?? "soon").font(M.usageForecastFontSize).weight("semibold").color(C.error).lineLimit(1)
        .fixedSize("horizontal").layoutPriority(2),
      Spacer({ minLength: 0 }),
    ]).frame({ maxWidth: "infinity", height: lineHeight(M.usageForecastFontSize) })
    : usageLine([{ text: "Both last past reset", color: C.usageText, weight: "semibold" }], M.usageForecastFontSize);
  const share = out ? f.keepPct : (f.keepRate > 0 ? Math.round(100 * f.todayRate / f.keepRate) : 0);
  const bar = usageBar(share, C.usageForecastBar, M.usageBarHeight);
  const tickGap = (M.usageTickHeight - M.usageBarHeight) / 2;
  return usageTile([
    head,
    usageLine([{ text: out
      ? "Slow to " + f.keepPct + "% of today's pace to last"
      : "Today's pace is " + share + "% of what lasts", color: C.usageDim }], M.usageDetailFontSize),
    out ? M.usageTileLineGap - tickGap : null,
    out
      ? ZStack({ alignment: "trailing" }, [
        bar,
        RoundedRectangle({ cornerRadius: M.usageTickWidth / 2 }).fill(C.error)
          .frame({ width: M.usageTickWidth, height: M.usageTickHeight }),
      ]).frame({ maxWidth: "infinity", height: M.usageTickHeight })
      : bar,
    out ? M.usageTileLineGap - tickGap : null,
    HStack({ spacing: 0 }, [
      Text(out ? "can keep " + f.keepRate + "/h" : "today " + f.todayRate + "/h")
        .font(M.usageEndsFontSize).color(C.usageFaint).lineLimit(1).truncation("tail"),
      Spacer({ minLength: 0 }),
      Text(out ? "today " + f.todayRate + "/h" : "can go " + f.keepRate + "/h")
        .font(M.usageEndsFontSize).color(C.usageFaint).lineLimit(1).truncation("tail"),
    ]).frame({ maxWidth: "infinity", height: lineHeight(M.usageEndsFontSize) }),
  ], out ? { fill: C.error + "14", edge: C.error + "2E" } : null);
}

// The head line of an agent tile: its glyph in its brand color, its name,
// and the percent at the trailing edge.
function usageHead(agent, name, pct, hot) {
  return HStack({ spacing: 0 }, [
    Image(AGENT_GLYPHS[agent]).font(M.usageGlyphFontSize[agent]).weight("bold").color(AGENT_COLORS[agent])
      .frame({ width: M.usageGlyphSide, height: M.usageGlyphSide }),
    Gap(M.usageGlyphGap),
    Text(name).font(M.usageNameFontSize).weight("semibold").color(C.usageText).lineLimit(1),
    Spacer({ minLength: 0 }),
    Text(pct == null ? "\u2013" : pct + "%").font(M.usageNameFontSize).weight("semibold")
      .color(hot ? C.error : C.usageText).lineLimit(1).fixedSize("horizontal"),
  ]).frame({ maxWidth: "infinity", height: M.usageHeadHeight });
}

// The tile that takes new work (the build's balance `takes`: the side that
// is not short, or the one that runs out later when both are) gets a faint
// wash and edge in its brand color.
function takesWash(agent, takes) {
  const c = AGENT_COLORS[agent];
  return takes === agent ? { fill: c + "0F", edge: c + "40" } : null;
}

// Claude over all the accounts that count (claude-swap still fetches their
// usage): the combined weekly percent and bar, a thin "Fable" bar for the
// Fable weekly cap averaged over them (an account out of weekly room counts
// as 100), then the active account's percent,
// red with "last with room" when no other account is below the switch lines,
// and the next refill in green ("+99% at 7 PM"). The active account's short
// label is the tooltip. Display only: a tap does nothing.
function claudeTile(a) {
  const indent = M.usageIndent;
  const fable = a.fablePct == null ? null : HStack({ spacing: 0 }, [
    Gap(indent),
    Text("Fable").font(M.usageDetailFontSize).color(C.usageDim).lineLimit(1).fixedSize("horizontal"),
    Gap(M.usageSubGap),
    usageBar(a.fablePct, AGENT_COLORS.claude + "B3", M.usageSubBarHeight),
    Gap(M.usageSubGap),
    Text(a.fablePct + "%").font(M.usageDetailFontSize).color(C.usageDim).lineLimit(1).fixedSize("horizontal"),
  ]).frame({ maxWidth: "infinity", height: lineHeight(M.usageDetailFontSize) });
  const active = a.weeklyPct == null ? null
    : { text: "Active " + a.weeklyPct + "%" + (a.last ? ", last with room" : ""), color: a.last ? C.error : C.usageFaint };
  const refill = a.refill
    ? { text: "+" + a.refill.pct + "% " + (/^[A-Z][a-z]{2} \d/.test(a.refill.at) ? "" : "at ") + a.refill.at, color: C.refill }
    : null;
  return usageTile([
    usageHead("claude", "Claude", a.combinedPct, false),
    HStack({ spacing: 0 }, [Gap(indent), usageBar(a.combinedPct, AGENT_COLORS.claude, M.usageBarHeight)]),
    fable,
    usageLine([active, refill], M.usageDetailFontSize, indent),
  ], takesWash("claude", a.takes)).help("Active account " + a.label);
}

// Codex's weekly percent and bar, then its reset and, at its 24-hour pace
// with Codex working alone, when its room runs out: red when that comes
// before the reset. Display only.
function codexTile(c) {
  const t = c.trend;
  const alone = !t ? null
    : t.dry && t.emptyAt ? [{ text: "alone " }, { text: "out " + t.emptyAt, color: C.error, glue: true }]
    : [{ text: "lasts alone", color: C.usageFaint }];
  return usageTile([
    usageHead("codex", "Codex", c.weeklyPct, c.hot),
    HStack({ spacing: 0 }, [Gap(M.usageIndent), usageBar(c.weeklyPct, c.hot ? C.error : AGENT_COLORS.codex, M.usageBarHeight)]),
    usageLine([c.reset ? { text: "Resets " + c.reset } : null, ...(alone ?? [])], M.usageDetailFontSize, M.usageIndent),
  ], takesWash("codex", c.takes));
}

// A band above the rows: the forecast, Claude and Codex tiles, then a gap and
// one line per gated vault. It clears the titlebar buttons, or sits near the
// top in full screen (`fullScreen`, which cmux-fullscreen records and the
// build passes on, since a sidebar cannot see window state). The host wraps
// every JS sidebar in one scroll view, so the band scrolls with the list; it
// stays in view while the list fits.
// The bars are many small nodes, so each tile and line is keyed by what it
// draws: a change rebuilds that one and leaves the rest of the band.
const drawnAs = (read, build) => ForEach({ items: read, key: (v) => JSON.stringify(v) }, (v) => build(v()));
// The balance only tints an agent's tile, so its other fields stay out of the key.
const agentUsage = (key) => (widget(key) ? [{ ...widget(key), takes: widget("balance")?.takes }] : []);
// A vault with no unlock gate ("open") never changes, so it gets no line.
const gatedVaults = () => (widget("vaults") ?? []).filter((v) => v.state !== "open");
const hasTiles = () => !!(widget("forecast") || widget("account") || widget("codex"));

function widgetBand() {
  return ForEach({ items: () => (hasTiles() || gatedVaults().length > 0 ? [!!widget("fullScreen")] : []), key: String }, (fullScreen) =>
    VStack({ spacing: M.widgetSectionSpacing }, [
      If(hasTiles, () => VStack({ spacing: M.usageTileSpacing }, [
        drawnAs(() => (widget("forecast") ? [widget("forecast")] : []), forecastTile),
        drawnAs(() => agentUsage("account"), claudeTile),
        drawnAs(() => agentUsage("codex"), codexTile),
      ])),
      If(() => gatedVaults().length > 0, () => VStack({ spacing: M.widgetLineSpacing }, [drawnAs(gatedVaults, vaultWidget)])
        .paddingLeading(M.rowPaddingLeading)
        .paddingTrailing(M.rowPaddingTrailing)),
    ])
      .paddingTop(fullScreen()
        ? M.rowPaddingVertical - M.hostTitlebarInset - M.listTopCorrection
        : M.widgetPaddingTop)
      .paddingBottom(M.widgetPaddingBottom)
      .frame({ maxWidth: "infinity" }));
}

// The scheduler publishes its count independently of chat unread state.
function outstandingCount(w) {
  const match = /^Outstanding: ([0-9]+)$/.exec(w?.description ?? "");
  return match ? Number(match[1]) : null;
}

// Personal: the orchestrator card. A click selects the chat and reads it, as a
// plain row click does. It has no menu, no drag and no rename, so it stays first.
// Teal marks it: a full-height rail, a light wash and a larger agent glyph,
// with the status (bell, working symbol, unread badge) at the trailing edge and the
// note lines starting under the title text.
function orchestratorRow() {
  const w = () => orchestratorWs();
  return If(() => !!w(), () => {
    const sel = () => isSelected(w());
    const lead = () => leadingKind(w());
    const outstanding = () => outstandingCount(w());
    const unread = () => outstanding() == null && ((w()?.unread ?? 0) > 0 || decisionsOf(w()) > 0);
    const working = () => agentRunning(w()) || spinnerKind(lead());
    const titleIndent = M.orchestratorGlyphSide + M.orchestratorGlyphTitleSpacing;
    const titleLine = HStack({ spacing: 0 }, [
      Image(() => agentGlyph(w()) ?? "circle").font(M.orchestratorGlyphFontSize).weight("bold")
        .color(() => (sel() ? C.selected : ORCHESTRATOR_TEAL))
        .frame({ width: M.orchestratorGlyphSide, height: M.orchestratorGlyphSide }),
      Gap(M.orchestratorGlyphTitleSpacing),
      Text("Orchestrator").font(M.orchestratorTitleFontSize).weight("bold")
        .color(() => (sel() ? C.selected : C.primary))
        .lineLimit(1).fixedSize("horizontal")
        .frame({ height: M.orchestratorTitleLineHeight }),
      If(() => outstanding() > 0, () => Group([
        Gap(7),
        Text(() => String(outstanding()))
          .font(M.headerUnreadFontSize).weight("semibold")
          .color(() => sel() ? C.selected : "#100F0F")
          .paddingHorizontal(M.headerUnreadPadH + 1)
          .paddingVertical(M.headerUnreadPadV)
          .background(() => sel() ? C.selectedBadgeFill : ORCHESTRATOR_TEAL)
          .cornerRadius(8)
          .help("Outstanding tasks"),
      ])),
      Spacer({ minLength: 0 }),
      If(() => titleBell(w()), () => Group([
        Image(() => glyphSymbol("needsInput") ?? "bell.fill").font(M.bellFontSize)
          .color(() => (sel() ? C.selected95 : C.needsInput))
          .frame({ width: M.closeSide, height: M.closeSide }),
        Gap(M.noteIconGap),
      ])),
      // The rows' own working glyph: the host draws a ProgressView at its full
      // 32 pt whatever its frame, which does not fit the title line.
      If(() => working() && !titleBell(w()), () => Group([
        Image("progress.indicator").font(M.compactGlyphFontSize)
          .color(() => (sel() ? C.selected80 : C.secondary))
          .frame({ width: M.spinnerSide, height: M.spinnerSide }),
      ])),
      If(unread, () => Group([Gap(M.noteIconGap), unreadBadge(w)])),
    ]).frame({ maxWidth: "infinity", height: M.orchestratorTitleLineHeight });

    const notes = ForEach({ items: () => noteLines(w()), key: (n) => n.key }, (n) =>
      HStack({ spacing: 0 }, [
        If(() => !!n()?.icon, () => Group([
          Image(() => n()?.icon ?? "circle").font(M.noteIconFontSize).weight("medium")
            .color(() => (sel() ? C.selected84 : (n()?.key === "highlight" ? C.decision : C.secondary)))
            .frame({ width: M.noteIconFontSize, height: M.noteIconFontSize }),
          Gap(M.noteIconGap),
        ])),
        Text(() => n()?.text ?? "").font(M.detailFontSize).color(() => (sel() ? C.selected84 : C.secondary))
          .lineLimit(1).truncation("tail"),
        Spacer({ minLength: 0 }),
      ])
        .paddingTop(M.noteLineSpacing)
        .paddingLeading(titleIndent)
        .frame({ maxWidth: "infinity" }));

    const rail = HStack({ spacing: 0 }, [
      RoundedRectangle({ cornerRadius: M.railCornerRadius })
        .fill(() => (sel() ? C.selected80 : ORCHESTRATOR_TEAL))
        .frame({ width: M.railWidth, maxHeight: "infinity" }),
    ])
      .paddingVertical(M.railVerticalInset)
      .paddingLeading(M.railInset);

    return HStack({ spacing: 0, alignment: "top" }, [
      rail,
      VStack({ spacing: 0 }, [titleLine, notes])
        .paddingLeading(M.railGlyphGap)
        .paddingTrailing(M.rowPaddingTrailing)
        .paddingVertical(M.orchestratorPaddingVertical)
        .frame({ maxWidth: "infinity" }),
    ])
      .fixedSize("vertical")
      .cornerRadius(M.orchestratorCornerRadius)
      .background(() => (sel() ? C.accent : ORCHESTRATOR_TEAL + "24"))
      .hoverBackground(() => (sel() ? C.accent : ORCHESTRATOR_TEAL + "38"))
      .paddingHorizontal(M.orchestratorMarginHorizontal)
      .paddingBottom(M.orchestratorMarginBottom)
      .frame({ maxWidth: "infinity" })
      .help("Orchestrator: always first; it cannot be moved or unpinned")
      // A plain select on every click: Cmd and Shift never add it to the
      // multi-selection, so no bulk menu action reaches it.
      .onTap(() => handleRowClick(w(), null));
  });
}

// Personal: All and Active, as a segmented control at the top of the list, with
// the search button beside it. The host wraps the whole sidebar in one scroll view
// and offers no sticky views, so the bar scrolls with the rows.
function filterBar() {
  const searching = () => !!pickerIn(SEARCH);
  const tab = (key, label) => {
    const on = () => filter() === key;
    return HStack({ spacing: 0 }, [
      Spacer({ minLength: 0 }),
      Text(label).font(M.filterFontSize).weight("semibold")
        .color(() => (on() ? C.primary : C.secondary)).lineLimit(1).fixedSize("horizontal"),
      Spacer({ minLength: 0 }),
    ])
      // The host draws a background before it applies a frame's height, so the
      // tab gets its height from padding.
      .paddingVertical(M.filterTabPaddingVertical)
      .frame({ maxWidth: "infinity" })
      .background(() => (on() ? C.filterTab : C.noWash))
      .cornerRadius(M.filterTabCornerRadius)
      .onTap(() => chooseFilter(key));
  };
  const button = (symbol, size) => HStack({ spacing: 0 }, [
    Image(symbol).font(size).weight("semibold").color(C.secondary)
      .frame({ width: M.searchSide, height: M.searchSide }),
  ]).cornerRadius(M.filterCornerRadius);
  const tabs = () => HStack({ spacing: M.searchGap }, [
    HStack({ spacing: 0 }, [tab("all", "All"), tab("active", "Active")])
      .padding(M.filterPadding)
      .background(C.filterTrack)
      .cornerRadius(M.filterCornerRadius)
      .frame({ maxWidth: "infinity" }),
    button("magnifyingglass", M.searchFontSize)
      .background(C.filterTrack).hoverBackground(C.filterTab)
      .onTap(() => setPicker({ groupId: SEARCH, query: "", rows: 0, all: false })),
  ]).frame({ maxWidth: "infinity" });
  const field = () => HStack({ spacing: 0 }, [
    pickerField(SEARCH),
    button("xmark", M.searchCloseFontSize).onTap(() => setPicker(null)),
  ]).background(C.filterTrack).cornerRadius(M.filterCornerRadius).frame({ maxWidth: "infinity" });
  return VStack({ spacing: 0 }, [
    If(() => !searching(), tabs),
    If(searching, field),
    If(() => searching() && pickerIn(SEARCH).query.trim() !== "", () =>
      VStack({ spacing: 0 }, [searchPanel()]).paddingTop(M.searchPanelGap).frame({ maxWidth: "infinity" })),
  ])
    .paddingTop(M.filterMarginTop)
    .paddingBottom(M.filterMarginBottom)
    .frame({ maxWidth: "infinity" });
}

// The search's results, under its field and above the groups, which stay as they are.
function searchPanel() {
  let last = picker;
  const p = () => (last = pickerIn(SEARCH) ?? last);
  const matches = () => searchMatches(p().query);
  const shown = () => {
    const all = matches();
    return p().all || all.length <= M.searchRows ? all : all.slice(0, M.searchRows - 1);
  };
  const hidden = () => matches().length - shown().length;
  // As tall as its longest list so far, so the groups below stay put while typing.
  let most = 1;
  const lines = () => (most = Math.max(most, shown().length + (hidden() > 0 ? 1 : 0)));
  return VStack({ spacing: 0 }, [
    VStack({ spacing: 0 }, [
      ForEach({ items: shown, key: itemKey }, (item) =>
        chatRow(item, () => itemKey(shown()[0]) === itemKey(item()), M.searchLeading, true)),
      If(() => hidden() > 0, () => moreRow(() => hidden() + " more", M.searchLeading)),
      If(() => shown().length === 0, () => noMatchRow(M.searchLeading)),
      Spacer({ minLength: 0 }),
    ]).frame(() => ({ maxWidth: "infinity", height: lines() * M.pickerRowHeight })),
  ])
    .padding(M.filterPadding)
    .cornerRadius(M.filterCornerRadius)
    // The same fill on hover: it is there to track the pointer (pickerRow's `lit`).
    .background(C.filterTrack)
    .hoverBackground(C.filterTrack)
    .frame({ maxWidth: "infinity" });
}

// --- root -------------------------------------------------------------------------------
sidebar(() =>
  VStack({ spacing: 0 }, [
    widgetBand(),
    orchestratorRow(),
    filterBar(),
    closeConfirmBar(),
    Reorderable(
      { items: renderEntries, key: (e) => e.key, spacing: M.rowSpacing, onMove: moveEntry },
      (e) => {
        const entry = e(); // kind, ids and edit field are fixed per key
        if (entry.kind === "picker") return pickerPanel(entry.groupId);
        if (entry.kind === "header") {
          return entry.editField ? groupEditRow(entry.groupId) : groupHeader(entry.groupId);
        }
        const w = () => workspaceById(entry.wsId);
        return entry.editField ? workspaceEditRow(w, e, entry.editField) : workspaceRow(w, e);
      }
    ),
  ].filter(Boolean)).paddingTop(M.listTopCorrection)
);
