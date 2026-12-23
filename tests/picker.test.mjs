// The new-chat picker and the search, run as cmux runs them: sidebar.js on cmux's own runtime
// prelude, with the host's side of the bridge stubbed. `click`, `press` and
// `blur` deliver events in the order the host does (JSSidebarEngine.eventSink
// and SceneTextFieldView in cmux 0.65.2).
//
// Run:  node --test tests/
// SIDEBAR=path tests another copy; CMUX_PRELUDE=path another cmux's prelude.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const SIDEBAR = process.env.SIDEBAR ?? new URL("../sidebar.js", import.meta.url);
const PRELUDE = process.env.CMUX_PRELUDE
  ?? "/Applications/cmux.app/Contents/Resources/CmuxSwiftRenderUI_CmuxSwiftRenderUI.bundle/Contents/Resources/SidebarRuntime.js";
const NOW = 1_800_000_000;
const DAY = 86400;

const closed = (n) => Array.from({ length: n }, (_, i) =>
  ({ n: ["app-login", "app-search", "app-icons", "app-sync", "app-export", "app-themes", "app-widgets", "app-fonts", "app-import"][i],
    r: "app-" + i + ".1700000000", at: NOW - DAY - i * 60 }));
const STATE = (n = 9) => ({ groupChat: "/bin/group-chat", closed: n ? { App: closed(n) } : {} });

class Host {
  constructor({ state = STATE(), wasm = true, filter } = {}) {
    this.calls = [];
    this.nodes = new Map();
    this.focused = null; // { id, finished }: the field with the keyboard
    this.wasm = wasm;
    this.load(filter ? { ...state, filter } : state);
  }

  load(state) {
    this.nodes = new Map();
    const g = {
      __host_applyOps: (json) => JSON.parse(json).forEach((op) => this.apply(op)),
      __host_action: (json) => this.calls.push(JSON.parse(json)),
      __host_log: () => {},
      __host_clipboardWrite: () => false,
      ...(this.wasm ? { WebAssembly } : { WebAssembly: undefined }),
    };
    this.g = vm.createContext(g);
    vm.runInContext(readFileSync(PRELUDE, "utf8"), this.g);
    const source = readFileSync(SIDEBAR, "utf8")
      .replace(/^const WIDGET_STATE = null;/m, () => "const WIDGET_STATE = " + JSON.stringify(state) + ";");
    vm.runInContext(source, this.g);
    this.data({
      clock: { epoch: NOW },
      selectedId: "w-two",
      groups: [{ id: "g1", name: "App", anchorId: "a1" }, { id: "g2", name: "Site", anchorId: "a2" }],
      workspaces: [
        { id: "a1", title: "App", group: "g1" },
        { id: "w-one", title: "app-tracing", group: "g1", unread: 2 },
        { id: "w-two", title: "app", group: "g1", selected: true },
        { id: "a2", title: "Site", group: "g2" },
        { id: "w-three", title: "site-pages", group: "g2" },
      ],
    });
  }

  apply(op) {
    if (op.op === "create") this.nodes.set(op.id, { id: op.id, type: op.type, props: {}, children: [] });
    const n = this.nodes.get(op.id);
    if (op.op === "update" && n) n.props[op.key] = op.value;
    if (op.op === "children" && n) n.children = op.children;
    if (op.op === "append" && n) n.children.push(op.child);
    if (op.op === "remove") this.nodes.delete(op.id);
    if (op.op === "root") this.root = op.id;
    // A field the click's handler creates takes the keyboard.
    if (op.op === "create" && op.type === "textfield" && this.clicking) this.mounted = op.id;
  }

  data(values) { for (const [k, v] of Object.entries(values)) this.g.__setData(k, JSON.stringify(v)); }
  send(id, event, payload = {}) { this.g.__dispatch(id, event, JSON.stringify(payload)); }

  // controlTextDidEndEditing: once per editing session.
  blur() {
    const f = this.focused;
    this.focused = null;
    if (f && !f.finished) { f.finished = true; this.send(f.id, "submit", { text: f.text }); }
  }
  // The host takes the focus from the field before it delivers any event but the field's own.
  deliver(id, event, payload) {
    this.blur();
    this.clicking = true;
    this.mounted = null;
    this.send(id, event, payload);
    this.clicking = false;
    if (this.nodes.has(this.mounted)) this.focused = { id: this.mounted, text: this.nodes.get(this.mounted).props.text };
  }
  click(node) { assert.ok(node, "nothing to click"); this.deliver(node.id, "tap", {}); }
  type(text) { this.focused.text = text; this.focused.finished = false; this.send(this.focused.id, "edit", { text }); }
  press(key) {
    const f = this.focused;
    if (key === "Return") { f.finished = true; this.send(f.id, "submit", { text: f.text }); }
    if (key === "Escape") { f.finished = true; this.send(f.id, "cancel"); }
  }

  // --- the scene
  walk(id = this.root, out = []) {
    const n = this.nodes.get(id);
    if (!n) return out;
    out.push(n);
    n.children.forEach((c) => this.walk(c, out));
    return out;
  }
  text(node) { return this.walk(node.id).filter((n) => n.type === "text").map((n) => n.props.text).join(""); }
  tappable(label) {
    return this.walk().filter((n) => n.props.tappable && this.text(n).startsWith(label)).at(-1);
  }
  list() { return this.walk().find((n) => n.type === "reorderable"); }
  keys() { return JSON.parse(this.list().props.itemKeys); }
  panel() {
    const i = this.keys().findIndex((k) => k.startsWith("p:"));
    return i < 0 ? null : this.nodes.get(this.list().children[i]);
  }
  rows() { return this.walk(this.panel().id).filter((n) => n.props.tappable).map((n) => this.text(n)); }
  row(label) { return this.walk(this.panel().id).find((n) => n.props.tappable && this.text(n).startsWith(label)); }
  plus(group = "App") {
    return this.walk(this.header(group).id).find((n) => n.props.systemName === "plus");
  }
  header(group) { return this.walk().find((n) => n.props.fixed && n.props.tappable && this.text(n).startsWith(group)); }
  took() {
    return this.calls.splice(0).map((c) => c.method + ":" + (c.params.initial_command ?? c.params.workspace_id ?? c.params.group_id));
  }
}

// The run-loop turn after the events, and a while more, so that a late second action shows.
const settle = () => new Promise((done) => setTimeout(done, 30));
const NEW = "workspace.create:/bin/group-chat 'App'";
const RESUME = (i) => "workspace.create:/bin/group-chat --resume 'app-" + i + ".1700000000' 'App'";
const open = (options) => { const h = new Host(options); h.click(h.plus()); return h; };

test("+ opens the panel with a focused field, five closed chats and the rest folded", () => {
  const h = open();
  assert.deepEqual(h.keys().slice(0, 2), ["h:g1", "p:g1"]);
  assert.ok(h.focused);
  assert.equal(h.nodes.get(h.focused.id).props.placeholder, "Find a chat");
  assert.deepEqual(h.rows(), ["New chat", "app-loginYesterday", "app-searchYesterday", "app-iconsYesterday",
    "app-syncYesterday", "app-exportYesterday", "4 older"]);
  assert.equal(h.plus().props.rotation, 45);
  assert.equal(h.plus().props.showOnHover, false);
  assert.deepEqual(h.took(), []);
});

test("six closed chats all fit, so none are folded", () => {
  assert.equal(open({ state: STATE(6) }).rows().at(-1), "app-themesYesterday");
});

test("a group with no closed chats starts a new one at once", async () => {
  const h = open({ state: STATE(0) });
  await settle();
  assert.equal(h.panel(), null);
  assert.deepEqual(h.took(), [NEW]);
});

test("with no widget state the + makes a plain workspace at once", async () => {
  const h = open({ state: null });
  await settle();
  assert.equal(h.panel(), null);
  assert.equal(h.focused, null);
  assert.deepEqual(h.took(), ["workspace.group.new_workspace:g1"]);
});

for (const typed of ["", "zzz", "i"]) {
  test(`New chat clicked with ${JSON.stringify(typed)} typed starts one chat and nothing else`, async () => {
    const h = open();
    if (typed) h.type(typed);
    h.click(h.row("New chat"));
    await settle();
    assert.deepEqual(h.took(), [NEW]);
    assert.equal(h.panel(), null);
  });

  test(`+ clicked again with ${JSON.stringify(typed)} typed only closes`, async () => {
    const h = open();
    if (typed) h.type(typed);
    h.click(h.plus());
    await settle();
    assert.deepEqual(h.took(), []);
    assert.equal(h.panel(), null);
  });

  test(`Escape with ${JSON.stringify(typed)} typed only closes`, async () => {
    const h = open();
    if (typed) h.type(typed);
    h.press("Escape");
    await settle();
    assert.deepEqual(h.took(), []);
    assert.equal(h.panel(), null);
  });

  test(`a chat row clicked with ${JSON.stringify(typed)} typed goes to that chat only`, async () => {
    const h = open();
    if (typed) h.type(typed);
    h.click(h.tappable("site-pages"));
    await settle();
    assert.deepEqual(h.took(), ["workspace.select:w-three"]);
    assert.equal(h.panel(), null);
  });
}

test("a click on a match that is not the first resumes that one, once", async () => {
  const h = open();
  h.type("i");
  assert.ok(h.rows()[1].startsWith("app-icons"));
  h.click(h.row("app-import"));
  await settle();
  assert.deepEqual(h.took(), [RESUME(8)]);
});

for (const [how, end] of [["Return", (h) => h.press("Return")], ["focus loss", (h) => h.blur()]]) {
  test(`${how} with nothing typed only closes`, async () => {
    const h = open();
    end(h);
    await settle();
    assert.deepEqual(h.took(), []);
    assert.equal(h.panel(), null);
  });

  test(`${how} with text resumes the first match, once`, async () => {
    const h = open();
    h.type("sea");
    end(h);
    await settle();
    h.data({ clock: { epoch: NOW + 1 } });
    await settle();
    assert.deepEqual(h.took(), [RESUME(1)]);
    assert.equal(h.panel(), null);
  });

  test(`${how} with no match only closes`, async () => {
    const h = open();
    h.type("zzz");
    assert.deepEqual(h.rows(), ["New chat"]);
    assert.match(h.text(h.panel()), /No chats match/);
    end(h);
    await settle();
    assert.deepEqual(h.took(), []);
    assert.equal(h.panel(), null);
  });

  test(`${how} without WebAssembly settles at the clock's next tick`, async () => {
    const h = open({ wasm: false });
    h.type("sea");
    end(h);
    await settle();
    assert.deepEqual(h.took(), []);
    h.data({ clock: { epoch: NOW + 1 } });
    assert.deepEqual(h.took(), [RESUME(1)]);
  });
}

test("without WebAssembly a click still wins over the field", async () => {
  const h = open({ wasm: false });
  h.type("i");
  h.click(h.row("app-import"));
  h.data({ clock: { epoch: NOW + 1 } });
  await settle();
  assert.deepEqual(h.took(), [RESUME(8)]);
});

test("typing finds open chats too, a name's start before the middle of a word", async () => {
  const h = open();
  h.type("t");
  // "app-tracing" is open; app-export has its t in the middle.
  assert.deepEqual(h.rows().slice(1), ["app-tracingOpen", "app-themesYesterday", "app-exportYesterday",
    "app-widgetsYesterday", "app-fontsYesterday", "app-importYesterday"]);
  h.press("Return");
  await settle();
  assert.deepEqual(h.took(), ["workspace.select:w-one", "workspace.action:w-one"]); // and marked read
});

test("the first match is lit, and only while there is text", () => {
  const h = open();
  const glyphs = () => h.walk(h.panel().id).filter((n) => n.props.systemName === "return").length;
  const fills = () => h.walk(h.panel().id).filter((n) => n.props.hideOnHover).length;
  assert.deepEqual([glyphs(), fills()], [0, 0]);
  h.type("sea");
  assert.deepEqual([glyphs(), fills()], [1, 1]);
});

test("older unfolds the rest and keeps the text and the keyboard", async () => {
  const h = open();
  h.type("app");
  h.click(h.row("6 more"));
  await settle();
  assert.equal(h.rows().length, 1 + 11);
  assert.equal(h.focused?.text, "app");
  assert.deepEqual(h.took(), []);
  h.press("Escape");
  assert.equal(h.panel(), null);
});

test("a second + moves the panel, whatever the first field held", async () => {
  const state = STATE();
  state.closed.Site = [{ n: "site-map", r: "site-map.1700000000", at: NOW - DAY }];
  const h = open({ state });
  h.type("sea");
  h.click(h.plus("Site"));
  await settle();
  assert.deepEqual(h.keys().filter((k) => k.startsWith("p:")), ["p:g2"]);
  assert.deepEqual(h.took(), []);
});

test("a double-click on New chat does not also click the row that slides under it", async () => {
  const h = open();
  h.click(h.row("New chat"));
  h.click(h.tappable("app-tracing"));
  await settle();
  assert.deepEqual(h.took(), [NEW]);
});

test("a reload with a half-typed filter closes the panel and acts on nothing", async () => {
  const h = open();
  h.type("sea");
  h.load(STATE());
  h.blur(); // the old field is dropped: its submit reaches the new run
  await settle();
  h.data({ clock: { epoch: NOW + 1 } });
  assert.equal(h.panel(), null);
  assert.deepEqual(h.took(), []);
});

test("a group that goes away with the panel open acts on nothing", async () => {
  const h = open();
  h.type("sea");
  h.data({ groups: [], workspaces: [] });
  h.blur();
  await settle();
  assert.deepEqual(h.took(), []);
});

test("the Active tab keeps a group whose picker is open", () => {
  const h = new Host({ filter: "active" });
  assert.deepEqual(h.keys(), []);
  const live = [{ status: "working" }];
  const ws = [{ id: "a1", title: "App", group: "g1" }, { id: "w-one", title: "app-tracing", group: "g1", agents: live }];
  h.data({ workspaces: ws });
  h.click(h.plus());
  h.data({ workspaces: ws.map((w) => ({ ...w, agents: [] })) });
  assert.deepEqual(h.keys(), ["h:g1", "p:g1"]);
});

// --- drags: the panel is one more slot of the list
const move = (h, key, index, extra = {}) => {
  h.deliver(h.list().id, "move", { id: h.keys().find((k) => k.startsWith(key)), index, side: "above", ...extra });
  return h.calls.splice(0).map((c) => [c.method, c.params.group_id ?? c.params.index ?? JSON.parse(c.params.workspace_ids).join()]);
};

test("the Active tab keeps an idle coordinator while a chat in its group is active", () => {
  const rows = (recent) => new Host({ state: { ...STATE(), coordinators: ["w-two", "w-three"], recent }, filter: "active" }).keys().map((k) => k.replace(/^(w-\w+):.*/, "$1"));
  assert.deepEqual(rows(["w-one"]), ["h:g1", "w-two", "w-one"]);
  assert.deepEqual(rows(["w-two"]), ["h:g1", "w-two"]);
  assert.deepEqual(rows([]), []);
});

test("a drag with the panel open lands where it does with it closed, and closes it", async () => {
  // Closed: h:g1 one two h:g2 three. Open: h:g1 p:g1 one two h:g2 three.
  for (const [key, shut, side] of [["w-two", 1, "above"], ["w-three", 1, "above"], ["w-three", 2, "above"], ["w-one", 4, "above"]]) {
    const a = new Host(), b = open();
    b.type("sea");
    assert.deepEqual(move(b, key, shut + 1, { side }), move(a, key, shut, { side }), key + " to " + shut);
    await settle();
    assert.deepEqual(b.took(), []);
    assert.equal(b.panel(), null);
  }
});

test("a row dropped between the header and the panel joins the group", () => {
  for (const side of ["above", "below"]) {
    assert.deepEqual(move(open(), "w-three", 1, { side })[0], ["workspace.group.add", "g1"], side);
  }
});

test("a group drag moves the group, from its header or from the panel", () => {
  const want = [["workspace.reorder_many", "a2,w-three,a1,w-one,w-two"]];
  assert.deepEqual(move(new Host(), "h:g1", 2, { block: true }), want);
  assert.deepEqual(move(open(), "h:g1", 2, { block: true }), want);
  assert.deepEqual(move(open(), "p:g1", 3, { block: true }), want);
  assert.deepEqual(move(open(), "h:g2", 0, { block: true }), [["workspace.reorder_many", "a2,w-three,a1,w-one,w-two"]]);
});

test("a shift-click selects across the panel's slot only chats", async () => {
  const h = new Host();
  h.click(h.tappable("app-tracing"));
  h.took();
  h.click(h.plus());
  h.deliver(h.tappable("site-pages").id, "tap", { shift: true });
  await settle();
  const picked = h.walk().filter((n) => n.props.dragSet === "multi").length;
  assert.equal(picked, 3);
  assert.equal(h.panel(), null);
  assert.deepEqual(h.took(), []);
});

// --- live state: what `cmux-sidebar publish` puts in a header's progress label

const DATA = {
  groups: [{ id: "g1", name: "App", anchorId: "a1" }],
  workspaces: [{ id: "a1", title: "App", group: "g1" }, { id: "w-one", title: "app-tracing", group: "g1" },
    { id: "w-two", title: "app", group: "g1", selected: true }],
};
const label = (at, state) => "state:" + at + ":" + JSON.stringify(state).replace(/[%"\\\s]/g, encodeURIComponent);
function carry(h, on, text, ws = DATA.workspaces) {
  h.data({ groups: DATA.groups, workspaces: ws.map((w) => (w.id === on ? { ...w, progress: { value: 0, label: text } } : w)) });
}
const shown = (h) => h.walk().filter((n) => n.type === "text").map((n) => n.props.text);
const codex = (weeklyPct) => ({ codex: { weeklyPct, hot: false, trend: null }, account: { label: "a", weeklyPct: 20, combinedPct: 30 } });

test("a live change redraws what reads it and leaves the other nodes alone", () => {
  const h = new Host({ state: { ...STATE(), ...codex(41), at: NOW } });
  carry(h, "a1", label(NOW, { ...STATE(), ...codex(41) }));
  const row = h.tappable("app-tracing").id;
  assert.ok(shown(h).includes("41%"));
  const node = () => h.walk().find((n) => n.type === "text" && n.props.text === "Claude");
  const claude = node().id;
  let ops = 0;
  const apply = h.apply.bind(h);
  h.apply = (op) => { ops += 1; apply(op); };
  carry(h, "a1", label(NOW + 60, { ...STATE(), ...codex(42), tabs: { "w-one": 3 } }));
  assert.ok(shown(h).includes("42%") && !shown(h).includes("41%"));
  assert.ok(shown(h).includes("app-tracing (3)"));
  assert.equal(h.tappable("app-tracing").id, row);
  assert.equal(node().id, claude);
  const changed = ops;
  ops = 0;
  carry(h, "a1", label(NOW + 120, { ...STATE(), ...codex(42), tabs: { "w-one": 3 } }));
  assert.ok(ops < changed, ops + " of " + changed);
  assert.ok(shown(h).includes("42%"));
});

test("the band appears with the first live state", () => {
  const h = new Host({ state: null });
  assert.ok(!shown(h).includes("Codex"));
  carry(h, "a1", label(NOW, codex(7)));
  assert.ok(shown(h).includes("Codex") && shown(h).includes("7%"));
});

test("a broken or missing label keeps the last good state", () => {
  const h = new Host({ state: codex(41) });
  carry(h, "a1", label(NOW, codex(42)));
  for (const text of ["state:" + (NOW + 60) + ":%7B%22cod", "state:" + (NOW + 60) + ":%E0%A4%A", "notes:summary=x", ""]) {
    carry(h, "a1", text);
    assert.ok(shown(h).includes("42%"), text);
  }
});

test("the latest of two labels counts, and none older than the file", () => {
  const h = new Host({ state: { ...codex(41), at: NOW } });
  carry(h, "a1", label(NOW - 60, codex(40)));
  assert.ok(shown(h).includes("41%"));
  carry(h, "w-one", label(NOW + 60, codex(43)), DATA.workspaces.map((w) => (w.id === "a1" ? { ...w, progress: { value: 0, label: label(NOW + 30, codex(42)) } } : w)));
  assert.ok(shown(h).includes("43%"));
});

test("a live change keeps the open picker and its text", () => {
  const h = new Host();
  carry(h, "a1", label(NOW, STATE()));
  h.click(h.plus());
  h.type("sea");
  const field = h.focused.id;
  carry(h, "a1", label(NOW + 60, { ...STATE(), recent: ["w-one"] }));
  assert.ok(h.panel() && h.nodes.has(field));
});

test("a close, a collapse and a selection cmux never confirms come undone", () => {
  const h = new Host();
  const row = () => h.tappable("app-tracing");
  const at = (s) => h.data({ clock: { epoch: NOW + s } });
  h.click(h.walk(row().id).find((n) => n.props.systemName === "xmark"));
  assert.equal(row(), undefined);
  at(29);
  assert.equal(row(), undefined);
  at(31);
  assert.ok(row());
  h.click(h.header("App"));
  assert.equal(row(), undefined);
  at(40);
  assert.ok(row());
  const lit = () => JSON.stringify(h.walk(row().id).map((n) => n.props.background ?? null));
  const before = lit();
  h.click(row());
  assert.notEqual(lit(), before);
  at(50);
  assert.equal(lit(), before);
});

test("a resumed chat still listed two minutes later can be resumed again", async () => {
  const h = new Host();
  h.click(h.plus());
  h.click(h.row("app-login"));
  await new Promise((done) => setTimeout(done, 600)); // past the double-click guard
  h.click(h.plus());
  assert.equal(h.row("app-login"), undefined);
  h.click(h.plus());
  h.data({ clock: { epoch: NOW + 121 } });
  h.click(h.plus());
  assert.ok(h.row("app-login"));
});

// --- the search over every chat
const magnifier = (h) => h.walk().find((n) => n.props.tappable && n.type === "hstack"
  && h.walk(n.id).some((c) => c.props.systemName === "magnifyingglass"));
const SITE = { n: "site-login", r: "site-0.1700000000", at: NOW - DAY };
const search = ({ state = STATE(), ...options } = {}) => {
  const h = new Host({ state: { ...state, closed: { ...state.closed, Site: [SITE] } }, ...options });
  h.click(magnifier(h));
  return h;
};
const RESULT = /Open$|Yesterday$|more$/;
const found = (h) => h.walk().filter((n) => n.props.tappable && n.props.hoverBackground).map((n) => h.text(n)).filter((t) => RESULT.test(t));
const result = (h, label) => h.walk().find((n) => n.props.tappable && n.props.hoverBackground && RESULT.test(h.text(n)) && h.text(n).startsWith(label));
const groupKeys = (h) => h.keys().filter((k) => !k.startsWith("p:"));

test("the search button swaps the tabs for a focused field and shows nothing until text", () => {
  const h = search();
  assert.ok(h.focused);
  assert.equal(h.nodes.get(h.focused.id).props.placeholder, "Find a chat");
  assert.equal(h.tappable("Active"), undefined);
  assert.deepEqual(found(h), []);
  h.press("Escape");
  assert.ok(h.tappable("Active"));
  assert.ok(magnifier(h));
});

test("it finds open and closed chats of every group, and leaves the list alone", () => {
  const h = new Host();
  const before = h.keys();
  h.click(magnifier(h));
  h.type("s");
  assert.deepEqual(h.keys(), before);
  const g = search();
  g.type("login");
  assert.deepEqual(found(g), ["app-loginYesterday", "site-loginYesterday"]);
  g.type("site");
  assert.deepEqual(found(g), ["site-pagesOpen", "site-loginYesterday"]);
});

test("every word counts, in the name or the group's", () => {
  const h = search();
  h.type("log  SITE");
  assert.deepEqual(found(h), ["site-loginYesterday"]);
  h.type("log nowhere");
  assert.deepEqual(found(h), []);
  assert.match(h.text(h.nodes.get(h.root)), /No chats match/);
});

test("a chat not named after its group is found by the group, which it shows", () => {
  const h = search();
  h.data({ workspaces: [{ id: "a2", title: "Site", group: "g2" }, { id: "w-x", title: "notes", group: "g2" }, { id: "w-y", title: "loose site" }] });
  h.type("site");
  assert.deepEqual(found(h), ["loose siteOpen", "site-loginYesterday", "notesSiteOpen"]);
});

for (const [how, end] of [["Return", (h) => h.press("Return")], ["focus loss", (h) => h.blur()]]) {
  test(`${how} in the search picks the first match once, in its own group`, async () => {
    const h = search();
    h.type("site log");
    end(h);
    await settle();
    h.data({ clock: { epoch: NOW + 1 } });
    await settle();
    assert.deepEqual(h.took(), ["workspace.create:/bin/group-chat --resume 'site-0.1700000000' 'Site'"]);
    assert.ok(h.tappable("Active"));
  });
  test(`${how} in the search with no text or no match only closes`, async () => {
    for (const typed of ["", "zzz"]) {
      const h = search();
      if (typed) h.type(typed);
      end(h);
      await settle();
      assert.deepEqual(h.took(), []);
      assert.ok(h.tappable("Active"));
    }
  });
}

test("a click on a result, the close mark or a chat row does only that", async () => {
  let h = search();
  h.type("log"); // the second match, not the lit one
  h.click(result(h, "site-login"));
  await settle();
  assert.deepEqual(h.took(), ["workspace.create:/bin/group-chat --resume 'site-0.1700000000' 'Site'"]);
  h = search();
  h.type("log");
  h.click(h.walk().find((n) => n.props.tappable && n.type === "hstack" && h.walk(n.id).some((c) => c.props.systemName === "xmark")
    && !h.walk(n.id).some((c) => c.type === "text")));
  await settle();
  assert.deepEqual(h.took(), []);
  assert.ok(h.tappable("Active"));
  h = search();
  h.type("log");
  h.click(h.list() && h.walk(h.list().id).find((n) => n.props.tappable && h.text(n).startsWith("site-pages")));
  await settle();
  assert.deepEqual(h.took(), ["workspace.select:w-three"]);
});

test("the search lists eight lines, more unfolds the rest, and it never gets shorter while typing", () => {
  const h = search();
  h.type("a");
  assert.equal(found(h).length, 8);
  assert.match(found(h).at(-1), /^\d+ more$/);
  const tall = () => Math.max(...h.walk().filter((n) => n.type === "vstack" && n.props.height).map((n) => n.props.height));
  assert.equal(tall(), 8 * 24);
  h.type("app-sy");
  assert.deepEqual(found(h), ["app-syncYesterday"]);
  assert.equal(tall(), 8 * 24);
  h.type("a");
  h.click(result(h, found(h).at(-1)));
  assert.ok(found(h).length > 8);
  assert.equal(h.focused?.text, "a");
});

test("the search and a group's picker replace each other", () => {
  const h = search();
  h.click(h.plus());
  assert.deepEqual([!!h.panel(), !!h.tappable("Active")], [true, true]);
  h.click(magnifier(h));
  assert.deepEqual([!!h.panel(), !!h.tappable("Active")], [false, false]);
  assert.ok(groupKeys(h).includes("h:g1"));
});

// --- tooltips
const note = (o) => ({ progress: { label: "notes:" + Object.entries(o).map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&") } });
const tips = (h) => h.walk().filter((n) => n.props.text?.startsWith("\u2063")).map((n) => n.props.text.slice(1));

test("a managed row, a dimmed row, the Claude tile and the orchestrator carry their tips, unseen", () => {
  const due = NOW - 3 * 3600;
  const h = new Host({ state: { ...STATE(), due: { "w-three": due }, account: { label: "work", combinedPct: 40, weeklyPct: 40 } } });
  assert.equal(tips(h).length, 2);
  assert.ok(tips(h).includes("Active account work"));
  assert.ok(tips(h).some((t) => /^Last active [A-Z][a-z]{2} \d+, \d+:\d\d [AP]M$/.test(t)));
  const chats = (assignment) => [
    { id: "top", title: "orchestrator", description: "Outstanding: 3" },
    { id: "a1", title: "App", group: "g1" }, { id: "w-one", title: "app-tracing", group: "g1", ...note({ orchestrated: "1", assignment }) }];
  h.data({ workspaces: chats("Trace the slow start") });
  assert.deepEqual(tips(h).sort(), ["3 tasks outstanding", "Active account work", "Trace the slow start"]);
  h.data({ workspaces: chats("Trace the slow stop") });
  assert.ok(tips(h).includes("Trace the slow stop"));
  const carriers = h.walk().filter((n) => n.props.text?.startsWith("\u2063"));
  for (const n of carriers) {
    assert.deepEqual([n.props.color, n.props.showOnHover, n.props.width, n.props.height, n.props.layoutPriority], ["#00000000", true, 1, 1, 0]);
    // The nearest parent that tracks the pointer decides when it is there.
    const parent = (id) => h.walk().find((m) => m.children.includes(id));
    let up = parent(n.id);
    while (up && !up.props.hoverBackground) up = parent(up.id);
    assert.ok(up, "nothing tracks the pointer for " + n.props.text);
  }
});
