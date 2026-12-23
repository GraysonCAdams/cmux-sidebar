"""skill/scripts/cmux-sidebar against a stand-in cmux and a temporary home folder."""
import json
import os
import plistlib
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from urllib.parse import unquote

REPO = Path(__file__).resolve().parent.parent
TOOL = REPO / "skill/scripts/cmux-sidebar"
FAKE = '''#!%s
import fcntl, json, os, sys
path = os.environ["FAKE_STATE"]
lock = open(path + ".lock", "a")  # real cmux answers one call at a time
fcntl.flock(lock, fcntl.LOCK_EX)
s = json.load(open(path))
a = sys.argv[1:]
opt = lambda k: a[a.index(k) + 1]
s["calls"].append(a)
if s.get("refuse") and a[0] != "sessions":  # cmux's default socket mode, seen from launchd
    json.dump(s, open(path, "w"))
    sys.exit("Access denied - only processes started inside cmux can connect")
if a[0] == "tree":  # rows: surface -> [workspace, row title, tab title]
    if "rows" not in s: sys.exit("no tree")
    ws = {}
    for surface, (w, title, tab) in s["rows"].items():
        ws.setdefault(w, {"id": w, "title": title, "panes": [{"surfaces": []}]})["panes"][0]["surfaces"].append({"id": surface, "title": tab})
    print(json.dumps({"windows": [{"workspaces": list(ws.values())}]}))
elif a[0] == "sessions": print(json.dumps({"sessions": s.get("sessions", [])}))
elif a[:2] == ["agent", "message"]:
    m = {"id": "m%%d" %% len(s["messages"]), "state": s.get("deliver", "delivered"), "recipient_surface_id": a[2], "from": opt("--from"), "body": a[-1]}
    s["messages"].append(m)
    print(json.dumps(m))
elif a[:2] == ["agent", "inbox"]:
    print(json.dumps({"messages": [m for m in s["messages"] if opt("--surface") in (m["recipient_surface_id"], m.get("sender_surface_id")) and ("--state" not in a or m["state"] == opt("--state"))]}))
elif a[:2] == ["workspace-group", "list"]: print(json.dumps({"groups": s["groups"]}))
elif a[:2] == ["workspace", "list"]: print(json.dumps({"workspaces": s["workspaces"]}))
elif a[:2] == ["workspace-group", "create"]:
    n = len(s["groups"]) + 1
    s["groups"].append({"name": opt("--name"), "ref": "workspace_group:%%d" %% n, "member_workspace_ids": [], "member_workspace_refs": []})
    print("OK workspace_group:%%d" %% n)
elif a[:2] == ["workspace-group", "add"]:
    next(g for g in s["groups"] if g["ref"] == opt("--group"))["member_workspace_ids"].append(opt("--workspace"))
elif "--workspace" in a and opt("--workspace") in s.get("headers", {}) and a[0] in ("sidebar-state", "set-progress", "clear-progress"):
    header = opt("--workspace")
    if a[0] == "sidebar-state": print("cwd=/x\\nprogress=" + s["headers"][header])
    else: s["headers"][header] = "0.00 " + opt("--label") if a[0] == "set-progress" else "none"
elif a[0] == "sidebar-state": print("cwd=/x\\nprogress=" + s["progress"])
elif a[0] == "set-progress": s["progress"] = "0.00 " + opt("--label")
elif a[0] == "clear-progress": s["progress"] = "none"
elif a[0] == "sidebar": print("OK")
json.dump(s, open(path, "w"))
''' % sys.executable


class Case(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home = Path(self.tmp.name).resolve()
        self.state = self.home / "state.json"
        self.put(messages=[], groups=[], workspaces=[{"id": "W1", "ref": "workspace:1", "current_directory": str(self.home), "has_custom_title": False}], progress="none", calls=[])
        fake = self.home / "cmux"
        fake.write_text(FAKE)
        fake.chmod(0o755)
        launchctl = self.home / "launchctl"
        launchctl.write_text('#!/bin/sh\necho "$@" >> "$HOME/launchctl.log"\n')
        launchctl.chmod(0o755)
        self.env = {**os.environ, "HOME": str(self.home), "CMUX_SIDEBAR_CMUX": str(fake), "FAKE_STATE": str(self.state), "CMUX_WORKSPACE_ID": "W1",
                    "CMUX_SURFACE_ID": "S1", "CLAUDE_PID": str(os.getpid()), "CLAUDE_CODE_ENTRYPOINT": "cli", "CMUX_SIDEBAR_WAIT": "0",
                    "CMUX_SIDEBAR_LAUNCHCTL": str(launchctl), "GIT_CONFIG_NOSYSTEM": "1", "GIT_TERMINAL_PROMPT": "0"}

    def put(self, **kw):
        s = json.loads(self.state.read_text()) if self.state.exists() else {}
        self.state.write_text(json.dumps({**s, **kw}))

    def get(self, key):
        return json.loads(self.state.read_text())[key]

    def run_tool(self, *args, ok=True, stdin="", tool=TOOL):
        r = subprocess.run([sys.executable, str(tool), *args], capture_output=True, text=True, env=self.env, input=stdin)
        if ok:
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        return r

    def clone(self):
        """A clone of this repo with the working copy's tool, for whatever writes into the repo the
        tool is in. Never run `install` or `uninstall` from here: a worktree shares its hooks with the real clone."""
        d = self.home / "clone"
        subprocess.run(["git", "clone", "-q", str(REPO), str(d)], check=True)
        for name in ("skill", "dock", "tips", "sidebar.js"):
            if (REPO / name).is_dir():
                shutil.copytree(REPO / name, d / name, dirs_exist_ok=True, ignore=shutil.ignore_patterns("node_modules"))
            else:
                shutil.copy2(REPO / name, d / name)
        return d, d / "skill/scripts/cmux-sidebar"

    def rules(self, **kw):
        d = self.home / ".config/cmux-sidebar"
        d.mkdir(parents=True, exist_ok=True)
        (d / "groups.json").write_text(json.dumps(kw))

    def repo(self, name):
        d = self.home / name
        subprocess.run(["git", "init", "-q", str(d)], check=True)
        return d

    def members(self):
        return {g["name"]: g["member_workspace_ids"] for g in self.get("groups")}

    def hook(self, **event):
        return self.run_tool("hook", stdin=json.dumps(event))


class Rows(Case):
    """Grouping, notes, the hooks' part in both, and installing the sidebar."""

    def test_without_rules_a_row_goes_to_its_repo(self):
        self.run_tool("group", "--dir", str(self.repo("shop")))
        self.assertEqual(self.members(), {"shop": ["W1"]})

    def test_a_worktree_goes_with_its_repo(self):
        d = self.repo("shop")
        git = ["git", "-C", str(d), "-c", "user.name=t", "-c", "user.email=t@t"]
        subprocess.run([*git, "commit", "-q", "--allow-empty", "-m", "x"], check=True)
        subprocess.run([*git, "worktree", "add", "-q", str(self.home / "elsewhere")], check=True, capture_output=True)
        self.run_tool("group", "--dir", str(self.home / "elsewhere"))
        self.assertEqual(self.members(), {"shop": ["W1"]})

    def test_outside_a_repo_a_row_is_left_alone(self):
        self.assertIn("left ungrouped", self.run_tool("group").stdout)
        self.assertEqual(self.members(), {})

    def test_rules_match_folder_then_title_and_color_the_row(self):
        self.rules(groups=[{"name": "Site", "color": "Blue", "paths": [str(self.home / "site*")]}, {"name": "Docs", "titles": ["docs-*"]}], default=None)
        self.assertIn("would go in Site", self.run_tool("group", "--dir", str(self.home / "site-v2/src"), "--dry-run").stdout)
        self.assertIn("would go in Docs", self.run_tool("group", "--title", "Docs-api", "--dry-run").stdout)
        self.assertIn("left ungrouped", self.run_tool("group", "--title", "other", "--dry-run").stdout)
        self.assertEqual(self.members(), {})
        self.run_tool("group", "--dir", str(self.home / "site"))
        self.assertIn(["workspace-action", "--workspace", "W1", "--action", "set-color", "--color", "Blue"], self.get("calls"))

    def test_a_row_a_person_grouped_stays_unless_forced(self):
        self.put(groups=[{"name": "Mine", "ref": "workspace_group:1", "member_workspace_ids": ["W1"], "member_workspace_refs": []}])
        d = str(self.repo("shop"))
        self.assertIn("left there", self.run_tool("group", "--dir", d).stdout)
        self.assertEqual(self.members(), {"Mine": ["W1"]})
        self.run_tool("group", "--dir", d, "--force")
        self.assertEqual(self.members()["shop"], ["W1"])

    def test_two_chats_starting_at_once_share_one_group(self):
        d = str(self.repo("shop"))
        ps = [subprocess.Popen([sys.executable, str(TOOL), "group", w, "--dir", d], env=self.env, stdout=subprocess.DEVNULL) for w in ("W1", "W2", "W3")]
        self.assertEqual([p.wait() for p in ps], [0, 0, 0])
        self.assertEqual(sorted(self.members()["shop"]), ["W1", "W2", "W3"])

    def test_notes_merge_survive_odd_characters_and_clear(self):
        self.run_tool("note", "W1", "last", "9:30 AM", "summary", 'say "a & b" = 50% \\ é')
        self.run_tool("note", "W1", "last", "9:31 AM")
        self.assertIn("last=9%3A31%20AM&summary=say%20%22a%20%26%20b%22%20%3D%2050%25%20%5C%20%C3%A9", self.get("progress"))
        self.run_tool("note", "W1", "last", "", "summary", "")
        self.assertEqual(self.get("progress"), "none")

    def test_a_real_progress_bar_is_left_alone(self):
        for bar in ("0.40 Building", "0.40"):
            self.put(progress=bar)
            self.assertNotEqual(self.run_tool("note", "W1", "last", "x", ok=False).returncode, 0)
            self.assertEqual(self.get("progress"), bar)

    def test_hooks_group_on_start_and_summarise_on_stop(self):
        self.hook(hook_event_name="SessionStart", cwd=str(self.repo("shop")))
        self.assertEqual(self.members(), {"shop": ["W1"]})
        self.hook(hook_event_name="Stop", last_assistant_message="## Done\n```\ncode here\n```\n**It works** and [the page](http://x) loads. More.")
        self.assertIn("summary=It%20works%20and%20the%20page%20loads.", self.get("progress"))
        self.assertIn("agent=claude", self.get("progress"))

    def test_a_hook_never_fails_a_chat(self):
        self.run_tool("hook", stdin="not json")
        self.env["CMUX_SIDEBAR_CMUX"] = str(self.home / "missing")
        self.hook(hook_event_name="SessionStart", cwd="/")
        del self.env["CMUX_WORKSPACE_ID"]
        self.assertEqual(self.hook(hook_event_name="Stop").stderr, "")

    def test_install_twice_keeps_other_settings_and_adds_hooks_once(self):
        settings = self.home / ".claude/settings.json"
        settings.parent.mkdir()
        settings.write_text(json.dumps({"model": "opus", "hooks": {"Stop": [{"hooks": [{"type": "command", "command": "mine"}]}]}}))
        self.run_tool("install", "--hooks", tool=self.clone()[1])
        self.run_tool("install", "--hooks", tool=self.home / ".local/bin/cmux-sidebar")
        s = json.loads(settings.read_text())
        self.assertEqual(s["model"], "opus")
        self.assertEqual([h["command"] for e in s["hooks"]["Stop"] for h in e["hooks"]], ["mine", '"$HOME/.local/bin/cmux-sidebar" hook'])
        self.assertEqual(len(list(settings.parent.glob("settings.json.bak-*"))), 1)
        self.assertTrue((self.home / ".claude/skills/cmux-sidebar/SKILL.md").exists())
        self.assertEqual((self.home / ".config/cmux/sidebars/custom.js").read_text(), (REPO / "sidebar.js").read_text())
        self.assertNotIn("no   hooks", self.run_tool("doctor", tool=self.home / "clone/skill/scripts/cmux-sidebar").stdout)
        self.assertNotIn("SessionEnd", s["hooks"])
        self.assertFalse((self.home / "launchctl.log").exists())

    def test_install_will_not_replace_a_generated_sidebar_or_a_foreign_link(self):
        f = self.home / ".config/cmux/sidebars/custom.js"
        f.parent.mkdir(parents=True)
        f.write_text('const WIDGET_STATE = {"tabs":{}}; // @widget-state\n')
        tool = self.clone()[1]
        self.assertNotEqual(self.run_tool("install", ok=False, tool=tool).returncode, 0)
        self.assertIn("tabs", f.read_text())
        skill = self.home / ".claude/skills/cmux-sidebar"
        skill.unlink()
        skill.mkdir()
        self.assertNotEqual(self.run_tool("install", ok=False, tool=tool).returncode, 0)


class Dock(Case):
    """`install --dock`: the Needs attention pane's program, hooks and tools, with stand-ins for npm and claude."""

    def setUp(self):
        super().setUp()
        for name, body in (("npm", 'echo "$PWD $@" >> "$HOME/npm.log"; mkdir -p node_modules; cp package-lock.json node_modules/.package-lock.json'),
                           ("claude", 'echo "$@" >> "$HOME/claude.log"; [ "$2" = add ] && printf \'{"mcpServers":{"cmux-attention":{"command":"%s"}}}\' "$7" > "$HOME/.claude.json"; exit 0')):
            f = self.home / name
            f.write_text("#!/bin/sh\n%s\n" % body)
            f.chmod(0o755)
        # A port of its own, so `stop` cannot reach a real viewer.
        self.env.update(CMUX_SIDEBAR_NPM=str(self.home / "npm"), CMUX_SIDEBAR_CLAUDE=str(self.home / "claude"), CMUX_ATTENTION_PORT="47391")
        self.settings = self.home / ".claude/settings.json"
        self.settings.parent.mkdir()
        self.mine = {"enabledPlugins": {"pinned-answers@somewhere": True, "show-your-work@somewhere": False}, "hooks": {"PostToolUse": [{"hooks": [{"type": "command", "command": "mine"}]}]}}
        self.settings.write_text(json.dumps(self.mine))
        self.link = self.home / ".local/bin/cmux-attention"

    def commands(self, event):
        return [h["command"] for e in json.loads(self.settings.read_text())["hooks"].get(event, []) for h in e["hooks"]]

    def test_install_update_and_uninstall(self):
        d, tool = self.clone()
        out = self.run_tool("install", "--dock", tool=tool).stdout
        self.assertEqual(self.link.resolve(), d / "dock/bin/cmux-attention")
        self.assertIn("claude plugin uninstall pinned-answers@somewhere", out)
        self.assertNotIn("show-your-work", out)
        self.assertIn("mcp add --scope user cmux-attention -- %s mcp" % self.link, (self.home / "claude.log").read_text())
        self.assertIn("%s ci --omit=dev" % (d / "dock"), (self.home / "npm.log").read_text())
        self.assertEqual(self.commands("PostToolUse")[0], "mine")
        self.assertIn("hook step --agent claude", self.commands("PostToolUse")[1])
        self.assertEqual(len(self.commands("UserPromptSubmit")), 2)  # the sidebar's and the pane's
        waits = [h.get("async") for e in json.loads(self.settings.read_text())["hooks"]["UserPromptSubmit"] for h in e["hooks"] if "cmux-attention" in h["command"]]
        self.assertEqual(waits, [False])
        doctor = self.run_tool("doctor", tool=tool).stdout
        self.assertIn("ok   Needs attention pane", doctor)
        self.assertIn("no   no older plugin", doctor)
        # What `update` runs: no --dock, and the pane stays, with nothing added or fetched twice.
        before = self.settings.read_text()
        self.run_tool("install", tool=tool)
        self.assertEqual(self.settings.read_text(), before)
        self.assertEqual(len((self.home / "claude.log").read_text().splitlines()), 1)
        self.assertEqual(len((self.home / "npm.log").read_text().splitlines()), 1)
        # An update that needs other packages gets them.
        lock = d / "dock/package-lock.json"
        lock.write_text(lock.read_text().replace('"node_modules/marked": {\n      "version": "', '"node_modules/marked": {\n      "version": "9'))
        self.run_tool("install", tool=tool)
        self.assertEqual(len((self.home / "npm.log").read_text().splitlines()), 2)
        # The person's plugins are theirs to remove.
        self.run_tool("uninstall", tool=tool)
        self.assertEqual(json.loads(self.settings.read_text()), self.mine)
        self.assertFalse(self.link.is_symlink())
        self.assertIn("mcp remove --scope user cmux-attention", (self.home / "claude.log").read_text())

    def test_a_chat_is_told_of_the_pane_only_where_it_is_installed(self):
        tool = self.clone()[1]
        start = lambda: self.run_tool("hook", stdin=json.dumps({"hook_event_name": "SessionStart", "cwd": str(self.home), "session_id": "one"}), tool=tool).stdout
        self.assertEqual(start(), "")
        self.run_tool("install", "--dock", tool=tool)
        self.assertIn("pin_item", json.loads(start())["hookSpecificOutput"]["additionalContext"])

    def test_without_a_new_enough_node_the_rest_is_installed_and_said_so(self):
        old = self.home / "bin/node"
        old.parent.mkdir()
        old.write_text('#!/bin/sh\necho "20.1.0 $0"\n')
        old.chmod(0o755)
        tool = self.clone()[1]
        text = tool.read_text()  # this Mac's own Nodes must not be found
        tool.write_text(text.replace('"/opt/homebrew/bin/node", "/usr/local/bin/node",', ""))
        self.env["PATH"] = "%s:/usr/bin:/bin" % old.parent
        r = self.run_tool("install", "--dock", ok=False, tool=tool)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("needs Node 22.18", r.stderr)
        self.assertFalse(self.link.is_symlink())
        self.assertTrue((self.home / ".config/cmux/sidebars/custom.js").exists())

    def test_another_program_of_that_name_is_left_alone(self):
        self.link.parent.mkdir(parents=True)
        self.link.write_text("theirs")
        self.assertIn("already exists", self.run_tool("install", "--dock", ok=False, tool=self.clone()[1]).stderr)
        self.assertEqual(self.link.read_text(), "theirs")


class Publishing(Case):
    """`check` and the pre-push hook, against a bare repo as the remote."""

    def git(self, *args, ok=True, **env):
        r = subprocess.run(["git", "-C", str(self.home / "clone"), "-c", "user.name=t", *args], capture_output=True, text=True, env={**self.env, **env})
        if ok:
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        return r

    def commit(self, name, text, message="more", email="me@home.example"):
        path = self.home / "clone" / name
        path.write_bytes(text if isinstance(text, bytes) else text.encode())
        self.git("add", "-A")
        self.git("-c", "user.email=" + email, "commit", "-qm", message)

    def remote(self):
        """A clone with the hook installed, pushing to a bare repo that has everything so far."""
        d, tool = self.clone()
        self.git("config", "--local", "user.email", "me@home.example")
        self.git("checkout", "-qB", "main")
        self.commit("base.md", "base\n")
        subprocess.run(["git", "init", "-q", "--bare", str(self.home / "remote.git")], check=True)
        self.git("remote", "set-url", "origin", str(self.home / "remote.git"))
        self.git("push", "-q", "origin", "main")
        self.rules(private_words=["Acme"], public_words=["Docs"])
        self.assertIn("push     checked by", self.run_tool("install", "--skill-only", tool=tool).stdout)
        return d, tool

    def there(self, ref):
        return self.git("ls-remote", str(self.home / "remote.git"), ref).stdout.split("\t")[0]

    def test_check_stops_on_group_names_private_words_and_home_paths(self):
        d, tool = self.clone()
        self.git("config", "--local", "user.email", "me@home.example")
        self.commit("base.md", "base\n")
        self.put(groups=[{"name": "Falcon"}, {"name": "Docs"}])
        self.rules(private_words=["Acme"], public_words=["Docs"])
        (d / "new.md").write_text("Docs are fine, falconry too\n")
        self.run_tool("check", "HEAD", tool=tool)
        for bad in ("the falcon chat", "for ACME only", "see /Users" + "/someone/x", "++ Acme"):
            (d / "new.md").write_text(bad + "\n")
            self.assertEqual(self.run_tool("check", "HEAD", tool=tool, ok=False).returncode, 1, bad)
            self.git("add", "new.md")
            self.assertEqual(self.run_tool("check", "HEAD", tool=tool, ok=False).returncode, 1, "staged " + bad)
            self.git("rm", "-qf", "--cached", "new.md")
        (d / "new.md").unlink()
        self.commit("acme.md", "nothing\n")
        self.assertIn("acme.md", self.run_tool("check", "HEAD~1", tool=tool, ok=False).stdout)
        self.commit("other.md", "nothing\n", "fix for Acme")
        self.assertEqual(self.run_tool("check", "HEAD~1", tool=tool, ok=False).returncode, 1)

    def test_check_finds_a_listed_word_inside_a_longer_one(self):
        d, tool = self.clone()
        self.git("config", "--local", "user.email", "me@home.example")
        self.commit("base.md", "base\n")
        self.put(groups=[{"name": "Falcon"}])
        self.rules(private_words=["Acme", "HR"])
        for text, code in (("class AcmePortal", 1), ("acme_portal", 1), ("the HR form", 1), ("three falcons", 0)):
            (d / "new.md").write_text(text + "\n")
            self.assertEqual(self.run_tool("check", "HEAD", tool=tool, ok=False).returncode, code, text)

    def test_check_wants_the_email_chosen_for_this_clone(self):
        _, tool = self.clone()
        self.commit("base.md", "base\n")
        self.run_tool("check", "HEAD", tool=tool)  # nothing unpublished, so no email needed yet
        r = self.run_tool("check", "HEAD~1", tool=tool, ok=False)
        self.assertEqual(r.returncode, 1)
        self.assertIn("config --local user.email", r.stdout)
        self.git("config", "--local", "user.email", "me@home.example")
        self.run_tool("check", "HEAD~1", tool=tool)
        self.commit("a.md", "a\n", email="me@work.example")
        self.assertIn("me@work.example", self.run_tool("check", "HEAD~1", tool=tool, ok=False).stdout)
        self.git("-c", "user.email=me@work.example", "commit", "-q", "--amend", "--no-edit", "--author", "t <me@home.example>")
        self.assertIn("me@work.example", self.run_tool("check", "HEAD~1", tool=tool, ok=False).stdout)  # the committer

    def test_a_push_is_blocked_by_what_it_would_publish(self):
        self.remote()
        self.commit("a.md", "fine\n")
        self.git("push", "-q", "origin", "main")
        self.assertEqual(self.there("main"), self.git("rev-parse", "main").stdout.strip())
        good = self.there("main")
        # A word that a later commit takes out again is published all the same.
        self.commit("a.md", "Acme\n")
        self.commit("a.md", "fine\n")
        r = self.git("push", "origin", "main", ok=False)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("Acme", r.stdout + r.stderr)
        self.assertEqual(self.there("main"), good)
        # Not from HEAD, and to a branch the remote does not have.
        self.git("branch", "side")
        self.git("reset", "-q", "--hard", good)
        self.assertNotEqual(self.git("push", "origin", "side:refs/heads/new", ok=False).returncode, 0)
        self.assertEqual(self.there("new"), "")
        self.git("push", "-q", "origin", "main:refs/heads/new")
        self.git("push", "-q", "origin", ":refs/heads/new")  # deleting one publishes nothing

    def test_a_push_asks_the_remote_what_it_has_not_the_last_fetch(self):
        self.remote()
        good = self.git("rev-parse", "main").stdout.strip()
        self.commit("a.md", "Acme\n")
        self.git("update-ref", "refs/remotes/origin/main", "main")  # as after the remote's history was cleaned
        self.assertNotEqual(self.git("push", "origin", "main", ok=False).returncode, 0)
        self.assertEqual(self.there("main"), good)

    def test_merges_and_tags_are_read_too(self):
        self.remote()
        self.git("checkout", "-qb", "side")
        self.commit("b.md", "b\n")
        self.git("checkout", "-q", "main")
        self.commit("c.md", "c\n")
        self.git("-c", "user.email=me@home.example", "merge", "-q", "--no-commit", "--no-ff", "side")
        self.commit("c.md", "Acme slipped into the merge\n", "merge")
        self.assertNotEqual(self.git("push", "origin", "main", ok=False).returncode, 0)
        self.git("reset", "-q", "--hard", "side")
        for message, email in (("for Acme", "me@home.example"), ("fine", "me@work.example")):
            self.git("-c", "user.email=" + email, "tag", "-f", "-a", "v1", "-m", message)
            self.assertNotEqual(self.git("push", "origin", "v1", ok=False).returncode, 0, message)
        self.git("-c", "user.email=me@home.example", "tag", "-f", "-a", "v1", "-m", "fine")
        self.git("push", "-q", "origin", "v1")

    def test_a_push_with_the_wrong_email_or_a_picture_is_blocked(self):
        self.remote()
        good = self.there("main")
        self.commit("a.md", "a\n", email="me@work.example")
        self.assertNotEqual(self.git("push", "origin", "main", ok=False).returncode, 0)
        self.git("reset", "-q", "--hard", good)
        self.commit("shot.PNG", b"\x89PNG\0\xff")
        r = self.git("push", "origin", "main", ok=False)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("shot.PNG", r.stdout + r.stderr)
        self.assertEqual(self.there("main"), good)
        self.git("push", "-q", "origin", "main", CMUX_SIDEBAR_PICTURES_OK="1")
        self.commit("shot2.png", b"\x89PNG\0 by Acme \0")  # its metadata is still read
        self.assertNotEqual(self.git("push", "origin", "main", ok=False, CMUX_SIDEBAR_PICTURES_OK="1").returncode, 0)

    def test_a_push_is_blocked_when_the_check_cannot_run(self):
        self.remote()
        good = self.there("main")
        self.commit("a.md", "a\n")
        rules = self.home / ".config/cmux-sidebar/groups.json"
        kept = rules.read_text()
        rules.write_text("{")
        self.assertNotEqual(self.git("push", "origin", "main", ok=False).returncode, 0)
        rules.write_text(kept)
        self.put(refuse=True)
        self.assertNotEqual(self.git("push", "origin", "main", ok=False).returncode, 0)
        self.put(refuse=False)
        self.assertNotEqual(self.git("push", "origin", "main", ok=False, CMUX_SIDEBAR_CMUX=str(self.home / "missing")).returncode, 0)
        self.assertEqual(self.there("main"), good)
        self.git("push", "-q", "origin", "main")

    def test_someone_elses_pre_push_hook_stays_and_a_hidden_one_is_reported(self):
        _, tool = self.clone()
        hook = self.home / "clone/.git/hooks/pre-push"
        hook.write_text("#!/bin/sh\necho theirs\n")
        hook.chmod(0o755)
        self.assertIn("NOT checked", self.run_tool("install", "--skill-only", tool=tool).stdout)
        self.assertIn("theirs", hook.read_text())
        self.assertIn("no   pushes", self.run_tool("doctor", tool=tool).stdout)
        self.run_tool("uninstall", tool=tool)
        self.assertIn("theirs", hook.read_text())
        hook.unlink()
        # A core.hooksPath of the person's own hides the clone's hooks, unless its hook runs them.
        mine = self.home / "hooks"
        mine.mkdir()
        self.git("config", "--local", "core.hooksPath", str(mine))
        self.assertIn("git does not run", self.run_tool("install", "--skill-only", tool=tool).stdout)
        (mine / "pre-push").write_text('#!/bin/sh\nexec "$(git rev-parse --git-common-dir)/hooks/pre-push" "$@"\n')
        (mine / "pre-push").chmod(0o755)
        self.assertIn("ok   pushes", self.run_tool("doctor", tool=tool).stdout)
        self.run_tool("uninstall", tool=tool)
        self.assertFalse(hook.exists())
        self.assertTrue((mine / "pre-push").exists())


class Chats(Case):
    """The chat registry, coordinators and the generated sidebar. Site has a coordinator."""

    def setUp(self):
        super().setUp()
        self.dir = self.home / ".local/state/cmux-sidebar"
        (self.dir / "chats").mkdir(parents=True)
        (self.dir / "sidebar").write_text("custom")
        self.rules(groups=[{"name": "Site", "coordinator": True}, {"name": "Docs"}], default=None)
        self.put(rows={}, groups=[{"name": n, "id": "G" + n, "ref": "workspace_group:%d" % i, "member_workspace_ids": [], "member_workspace_refs": []}
                                  for i, n in enumerate(("Site", "Docs"))])

    def chat(self, sid, title, group="Site", hours=0.0, tab=None, **kw):
        """An open chat in a row of its own, last written to HOURS ago. Surface S-SID, workspace W-SID."""
        at = int(time.time() - hours * 3600)
        transcript = self.home / (sid + ".jsonl")
        transcript.write_text("{}")
        c = dict(dict(id=sid, title=title, named=True, group=group, dir=str(self.home), pid=os.getpid(), closed=None, started=at, prompt=at, stop=at,
                      active=at, turn="person", busy=False, asks=False, surface="S-" + sid, workspace="W-" + sid, transcript=str(transcript)), **kw)
        (self.dir / "chats" / (sid + ".json")).write_text(json.dumps(c))
        if not c["closed"]:
            groups = self.get("groups")
            next(g for g in groups if g["name"] == group)["member_workspace_ids"].append(c["workspace"])
            self.put(rows={**self.get("rows"), c["surface"]: [c["workspace"], title, tab or "claude"]}, groups=groups)
        return c

    def record(self, sid):
        f = self.dir / "chats" / (sid + ".json")
        return json.loads(f.read_text()) if f.exists() else None

    def as_chat(self, sid):
        self.env.update(CMUX_SURFACE_ID="S-" + sid, CMUX_WORKSPACE_ID="W-" + sid)

    def hook(self, sid="one", **event):
        (self.home / (sid + ".jsonl")).touch()
        return super().hook(session_id=sid, transcript_path=str(self.home / (sid + ".jsonl")), cwd=str(self.home), **event)

    def widget(self):
        self.run_tool("build")
        text = (self.home / ".config/cmux/sidebars/custom.js").read_text()
        return json.loads(next(l for l in text.splitlines() if l.endswith("// @widget-state"))[len("const WIDGET_STATE = "):-len("; // @widget-state")])

    def fails(self, *args):
        r = self.run_tool(*args, ok=False)
        self.assertNotEqual(r.returncode, 0, r.stdout)
        return r.stderr

    # ---- the registry

    def test_hooks_record_a_chat_from_start_to_end(self):
        self.put(rows={"S1": ["W1", "site-search", "claude"]})
        self.hook(hook_event_name="SessionStart", source="startup")
        c = self.record("one")
        self.assertEqual((c["title"], c["surface"], c["workspace"], c["busy"], c["prompt"]), ("site-search", "S1", "W1", False, 0))
        self.hook(hook_event_name="UserPromptSubmit", prompt="hi")
        self.assertTrue(self.record("one")["busy"] and self.record("one")["prompt"])
        self.hook(hook_event_name="Stop", last_assistant_message="Shall I merge it?")
        c = self.record("one")
        self.assertEqual((c["busy"], c["asks"], c["turn"]), (False, True, "person"))
        self.hook(hook_event_name="UserPromptSubmit", prompt="yes")
        self.assertFalse(self.record("one")["asks"])
        self.hook(hook_event_name="SessionEnd", reason="other")
        self.assertTrue(self.record("one")["closed"])
        self.hook(hook_event_name="Stop", last_assistant_message="late")  # async hooks can overtake each other
        self.assertTrue(self.record("one")["closed"])
        self.hook(hook_event_name="SessionStart", source="resume")
        self.assertIsNone(self.record("one")["closed"])

    def test_a_chat_nobody_wrote_to_or_that_was_cleared_leaves_no_record(self):
        self.hook(hook_event_name="SessionStart")
        self.hook(hook_event_name="SessionEnd", reason="other")
        self.assertIsNone(self.record("one"))
        self.hook(hook_event_name="UserPromptSubmit", prompt="hi")
        self.hook(hook_event_name="SessionEnd", reason="clear")
        self.assertIsNone(self.record("one"))

    def test_messages_and_background_tasks_are_not_the_person(self):
        self.chat("one", "site-search", hours=5)
        self.as_chat("one")
        before = self.record("one")["active"]
        for prompt in ("<task-notification>\n<summary>Stop hook feedback</summary>", "[cmux agent message] from site"):
            self.hook(hook_event_name="UserPromptSubmit", prompt=prompt)
            self.assertTrue(self.record("one")["busy"])
            self.hook(hook_event_name="Stop", last_assistant_message="Noted.")
            self.assertEqual(self.record("one")["active"], before, prompt)
        self.assertIn("site-search", self.run_tool("stale", "Site").stdout)
        self.hook(hook_event_name="UserPromptSubmit", prompt="and now?")
        self.assertGreater(self.record("one")["active"], before)

    def test_a_session_inside_another_chats_terminal_is_not_that_row(self):
        self.chat("one", "site-search")
        self.as_chat("one")
        self.env["CLAUDE_PID"] = "1"
        self.hook("two", hook_event_name="SessionStart")
        self.assertIsNone(self.record("two"))
        self.assertIsNone(self.record("one")["closed"])
        self.assertEqual(self.get("progress"), "none")
        self.env.update(CLAUDE_PID=str(os.getpid()), CLAUDE_CODE_ENTRYPOINT="sdk-cli")
        self.hook("two", hook_event_name="SessionStart")
        self.assertIsNone(self.record("two"))
        self.env["CLAUDE_CODE_ENTRYPOINT"] = "cli"  # the same process, after /clear
        self.hook("two", hook_event_name="SessionStart")
        self.assertTrue(self.record("one")["closed"])

    def test_a_killed_chat_is_closed_even_when_cmux_does_not_answer(self):
        gone = subprocess.Popen(["true"])
        gone.wait()
        self.chat("one", "site-search", pid=gone.pid)
        self.chat("two", "site-menu")
        self.put(refuse=True)
        self.assertEqual([c["n"] for c in self.widget()["closed"]["Site"]], ["site-search"])
        self.assertIsNone(self.record("two")["closed"])

    def test_without_orchestrate_nothing_is_recorded(self):
        (self.dir / "sidebar").unlink()
        self.hook(hook_event_name="UserPromptSubmit", prompt="hi")
        self.assertIsNone(self.record("one"))
        self.assertIn("agent=claude", self.get("progress"))
        self.assertIn("--orchestrate", self.fails("members"))

    # ---- coordinators

    def test_who_and_what_a_starting_chat_is_told(self):
        self.chat("lead", "site")
        self.chat("one", "site-search")
        self.chat("doc", "docs", "Docs")  # titled like its group, which has not opted in
        self.as_chat("one")
        self.assertIn("coordinator: site\n", self.run_tool("who").stdout)
        told = lambda sid: self.hook(sid, hook_event_name="SessionStart").stdout
        self.assertIn("coordinator, the chat `site`", json.loads(told("one"))["hookSpecificOutput"]["additionalContext"])
        self.as_chat("lead")
        self.assertIn("coordinator: this chat", self.run_tool("who").stdout)
        self.assertIn("You coordinate", told("lead"))
        self.as_chat("doc")
        self.assertIn("coordinator: none", self.run_tool("who").stdout)
        self.assertEqual(told("doc"), "")

    def test_tell_reaches_the_tab_the_chat_last_ran_in(self):
        self.chat("lead", "site")
        self.chat("one", "site-search")
        # The coordinator is also open in an older tab, listed first, where its bell was left on.
        self.put(rows={"S-old": ["W-lead", "site", "x"], **self.get("rows")})
        self.as_chat("one")
        self.assertIn("site: delivered", self.run_tool("tell", "started", "on search").stdout)
        m = self.get("messages")[-1]
        self.assertEqual((m["recipient_surface_id"], m["from"], m["body"]), ("S-lead", "site-search", "started on search"))
        self.env.update(CMUX_SURFACE_ID="S-new", CMUX_WORKSPACE_ID="W-new")
        self.put(rows={**self.get("rows"), "S-new": ["W-new", "site", "x"]}, groups=[{**g, "member_workspace_ids": g["member_workspace_ids"] + ["W-new"]} if g["name"] == "Site" else g for g in self.get("groups")])
        self.hook("lead", hook_event_name="UserPromptSubmit", prompt="hi")
        self.as_chat("one")
        self.run_tool("tell", "done")
        self.assertEqual(self.get("messages")[-1]["recipient_surface_id"], "S-new")
        self.assertIn("site-search -> site: done", self.run_tool("log").stdout)

    def test_tell_to_a_name_needs_one_chat(self):
        self.chat("lead", "site")
        self.chat("aaaaaaaa", "site-search")
        self.as_chat("lead")
        self.run_tool("tell", "--to", "site-search", "go")
        self.assertIn("name another one", self.fails("tell", "to myself"))
        self.chat("bbbbbbbb", "site-search")
        self.assertIn("several chats", self.fails("tell", "--to", "site-search", "go"))
        self.run_tool("tell", "--to", "bbbbbbbb", "go")
        self.assertEqual(self.get("messages")[-1]["recipient_surface_id"], "S-bbbbbbbb")
        self.assertIn("no open chat", self.fails("tell", "--to", "nobody", "go"))
        self.chat("doc", "docs-api", "Docs")
        self.as_chat("doc")
        self.assertIn("no coordinator", self.fails("tell", "hello"))

    def test_a_message_that_is_held_is_said_to_be_and_reported_once(self):
        self.chat("lead", "site")
        self.chat("one", "site-search")
        self.as_chat("one")
        self.put(deliver="queued", sessions=[{"session_id": "lead", "agent_lifecycle": "needsInput"}])
        self.assertIn("NOT delivered. It is waiting on an answer", self.run_tool("tell", "done").stdout)
        self.run_tool("build")
        self.assertEqual(len(self.get("messages")), 1)
        sent = json.loads((self.dir / "sent.json").read_text())
        (self.dir / "sent.json").write_text(json.dumps([{**m, "at": m["at"] - 301} for m in sent]))
        self.run_tool("build")
        self.run_tool("build")
        report = self.get("messages")[1:]
        self.assertEqual([m["recipient_surface_id"] for m in report], ["S-one"])
        self.assertIn("still not delivered: it is waiting on an answer", report[0]["body"])
        # One that did arrive in the meantime is not reported.
        self.put(deliver="read")
        (self.dir / "sent.json").write_text(json.dumps([{**sent[0], "id": "m9", "at": 0}]))
        self.run_tool("build")
        self.assertEqual(len(self.get("messages")), 2)

    def opened(self):
        return [json.loads(c[2]) for c in self.get("calls") if c[:2] == ["rpc", "workspace.create"]]

    def test_a_missing_coordinator_is_started_once_and_finds_the_message(self):
        self.chat("one", "site-search")
        self.chat("two", "site-menu")
        for sid in ("one", "two"):
            self.as_chat(sid)
            self.run_tool("tell", "hello from", sid)
        rows = self.opened()
        self.assertEqual([(r["title"], r["group_id"], r["focus"]) for r in rows], [("site", "workspace_group:0", False)])
        self.assertTrue(rows[0]["initial_command"].endswith("chat --coordinator Site"))
        self.assertIn("hello from two", self.run_tool("log", "site").stdout)
        self.chat("lead", "site")
        self.assertIn("already running", self.run_tool("ensure").stdout)
        self.assertIn("no coordinator", self.fails("ensure", "Docs"))

    # ---- the orchestrator, above the groups

    def above(self, on=True, **kw):
        """Turns the orchestrator on, with coordinators for both groups, and opens its chat."""
        self.rules(groups=[{"name": "Site", "coordinator": True}, {"name": "Docs", "coordinator": True}], default={"name": "Rest"}, **({"orchestrator": True} if on else {}))
        at = int(time.time() - 9 * 3600)
        (self.home / "top.jsonl").write_text("{}")
        (self.dir / "chats/top.json").write_text(json.dumps(dict(id="top", title="orchestrator", named=True, group=None, dir=str(self.home), pid=os.getpid(), closed=None,
            started=at, prompt=at, stop=at, active=at, turn="person", busy=False, asks=False, surface="S-top", workspace="W-top", transcript=str(self.home / "top.jsonl"))))
        self.put(rows={**self.get("rows"), "S-top": ["W-top", "orchestrator", "claude"]},
                 workspaces=self.get("workspaces") + [{"id": "W-top", "custom_title": "orchestrator", "has_custom_title": True}])

    def test_a_coordinator_reports_to_the_orchestrator_and_it_reaches_them_all(self):
        self.chat("lead", "site")
        self.chat("one", "site-search")
        self.chat("doc", "docs", "Docs")
        self.above()
        self.as_chat("one")
        self.run_tool("tell", "for my coordinator")
        self.assertEqual(self.get("messages")[-1]["recipient_surface_id"], "S-lead")
        self.assertIn("orchestrator: orchestrator", self.run_tool("who").stdout)
        self.as_chat("lead")
        self.assertIn("orchestrator: delivered", self.run_tool("tell", "site needs docs").stdout)
        self.assertEqual(self.get("messages")[-1]["recipient_surface_id"], "S-top")
        self.as_chat("top")
        self.assertIn("site -> orchestrator: site needs docs", self.run_tool("log").stdout)
        self.assertIn("name a chat", self.fails("tell", "who gets this"))
        before = len(self.get("messages"))
        self.run_tool("tell", "--coordinators", "the person says: freeze")
        self.assertEqual([m["recipient_surface_id"] for m in self.get("messages")[before:]], ["S-lead", "S-doc"])
        seen = self.run_tool("members").stdout
        for part in ("site-search", "[Site]", "[Docs]  (coordinator)", "(orchestrator)"):
            self.assertIn(part, seen)
        self.assertIn("coordinator of Docs: docs", self.run_tool("who").stdout)
        self.assertIn("You are the orchestrator", self.hook("top", hook_event_name="SessionStart").stdout)

    def test_the_orchestrator_stays_open_and_in_no_group(self):
        self.chat("one", "site-search", hours=9)
        self.above()
        self.assertNotIn("orchestrator", self.run_tool("stale", "orchestrator").stdout)
        self.assertIn("site-search", self.run_tool("stale", "orchestrator").stdout)
        self.assertIn("it is the orchestrator", self.fails("close", "orchestrator"))
        self.assertIn("left ungrouped", self.run_tool("group", "W-top", "--title", "orchestrator").stdout)
        self.assertIn("moved to Rest", self.run_tool("group", "W-new", "--title", "notes").stdout)

    def test_a_long_idle_chat_in_no_group_does_not_stop_the_build(self):
        self.above(on=False)
        self.assertIn("W-top", self.widget()["due"])

    def test_a_missing_orchestrator_is_started_once_above_the_groups(self):
        self.chat("lead", "site")
        self.above()
        (self.dir / "chats/top.json").unlink()
        self.as_chat("lead")
        for text in ("first", "second"):
            self.run_tool("tell", text)
        rows = self.opened()
        self.assertEqual([r["title"] for r in rows], ["orchestrator"])
        self.assertNotIn("group_id", rows[0])
        self.assertTrue(rows[0]["initial_command"].endswith("chat --coordinator orchestrator"))
        self.assertIn("site -> orchestrator: second", self.run_tool("log", "orchestrator").stdout)
        self.assertIn("You are the orchestrator", self.started("--coordinator", "orchestrator")[1])

    def test_without_the_setting_a_chat_called_orchestrator_is_like_any_other(self):
        self.chat("lead", "site")
        self.above(on=False)
        self.as_chat("lead")
        self.assertIn("name another one", self.fails("tell", "hello"))
        self.assertNotIn("orchestrator", self.run_tool("ensure").stdout)
        self.assertIn("moved to Rest", self.run_tool("group", "W-top", "--title", "orchestrator").stdout)

    def test_the_orchestrator_hears_of_a_message_whose_sender_has_closed(self):
        self.chat("lead", "site")
        self.above()
        self.put(deliver="queued")
        (self.dir / "sent.json").write_text(json.dumps([dict(id="m1", at=0, to="lead", name="site", group="Site", surface="S-lead", sender="gone")]))
        self.put(messages=[{"id": "m1", "recipient_surface_id": "S-lead", "state": "queued"}])
        self.run_tool("build")
        told = self.get("messages")[1:]
        self.assertEqual([m["recipient_surface_id"] for m in told], ["S-top"])
        self.assertIn("A closed chat's message to site", told[0]["body"])

    def test_stale_lists_only_idle_chats_nobody_waits_on(self):
        self.chat("lead", "site", hours=9)
        self.chat("old", "site-old", hours=3)
        self.chat("new", "site-new", hours=1)
        self.chat("asks", "site-asks", hours=3, asks=True)
        self.chat("busy", "site-busy", hours=3, busy=True)
        self.chat("bell", "site-bell", hours=3)
        self.chat("dialog", "site-dialog", hours=3)
        self.chat("esc", "site-esc", hours=3, busy=True)  # stopped with Escape, which runs no Stop hook
        self.put(sessions=[{"session_id": "bell", "agent_lifecycle": "needsInput"}])
        d = self.home / ".claude/sessions"
        d.mkdir(parents=True)
        for sid, status in (("dialog", "waiting"), ("esc", "idle")):
            (d / (sid + ".json")).write_text(json.dumps({"sessionId": sid, "pid": os.getpid(), "status": status}))
        listed = {l.split()[1] for l in self.run_tool("stale", "Site").stdout.splitlines()}
        self.assertEqual(listed, {"site-old", "site-esc"})
        # Neither is a chat with a decision open in the Needs attention pane; an answer there waits on nobody.
        boards = self.home / ".local/state/cmux-attention/chats"
        boards.mkdir(parents=True)
        for sid, kind in (("old", "decision"), ("esc", "answer")):
            (boards / ("claude_%s.json" % sid)).write_text(json.dumps({"pins": [{"kind": kind}]}))
        self.assertEqual({l.split()[1] for l in self.run_tool("stale", "Site").stdout.splitlines()}, {"site-esc"})
        self.assertIn("waiting on an answer", self.fails("close", "site-old"))
        shutil.rmtree(boards)
        self.assertEqual(set(self.widget()["due"]), {"W-old", "W-esc"})

    def test_close_refuses_a_chat_that_is_not_finished(self):
        self.chat("lead", "site")
        for sid, kw in (("busy", {"busy": True}), ("asks", {"asks": True}), ("mail", {}), ("done", {})):
            self.chat(sid, "site-" + sid, **kw)
        self.put(messages=[{"id": "x", "state": "queued", "recipient_surface_id": "S-mail", "sender_surface_id": "S-done"}])
        for name, why in (("site", "coordinates"), ("site-busy", "at work"), ("site-asks", "waiting on an answer"), ("site-mail", "1 undelivered")):
            self.assertIn(why, self.fails("close", name))
        self.assertFalse([c for c in self.get("calls") if "close" in c])
        self.run_tool("close", "site-done")
        self.assertIn(["workspace", "close", "W-done", "--force"], self.get("calls"))
        self.assertTrue(self.record("done")["closed"])

    def test_close_leaves_the_other_tabs_of_a_row(self):
        self.chat("one", "site-search")
        self.put(rows={**self.get("rows"), "S-shell": ["W-one", "site-search", "zsh"]})
        self.run_tool("close", "site-search")
        self.assertIn(["close-surface", "--workspace", "W-one", "--surface", "S-one", "--force"], self.get("calls"))
        self.assertFalse([c for c in self.get("calls") if c[:2] == ["workspace", "close"]])

    # ---- the sidebar and its commands

    def test_build_fills_in_the_sidebar_and_rewrites_it_only_on_a_change(self):
        self.chat("lead", "site")
        self.chat("old", "site-old", hours=3)
        self.chat("shut", "site-shut", hours=30, closed=1)
        self.chat("lost", "site-lost", hours=30, closed=1, dir=str(self.home / "gone"))
        two = self.chat("two", "docs-api", "Docs", hours=1)
        self.chat("three", "docs-api", "Docs", hours=1, workspace=two["workspace"])
        self.put(rows={**self.get("rows"), "S-three": ["W-two", "docs-api", "x"]})
        w = self.widget()
        self.assertEqual((w["coordinators"], w["recent"], w["tabs"], w["filter"]), (["W-lead"], ["W-lead"], {"W-two": 2}, "all"))
        self.assertEqual(w["due"], {"W-old": self.record("old")["active"] // 60 * 60})
        self.assertEqual(w["closed"], {"Site": [{"n": "site-shut", "r": "shut", "at": self.record("shut")["active"] // 60 * 60}]})
        f = self.home / ".config/cmux/sidebars/custom.js"
        self.assertEqual(len(f.read_text().splitlines()), len((REPO / "sidebar.js").read_text().splitlines()))
        os.utime(f, (1, 1))
        self.run_tool("build")
        self.assertEqual(f.stat().st_mtime, 1)
        self.run_tool("filter", "active")
        self.assertEqual(self.widget()["filter"], "active")
        self.assertNotEqual(f.stat().st_mtime, 1)

    def headers(self, **held):
        """Gives the groups header workspaces with these progress labels."""
        groups = self.get("groups")
        for g, h in zip(groups, sorted(held)):
            g["anchor_workspace_id"] = h
        self.put(groups=groups, headers=held)

    def live(self, header):
        kind, at, payload = self.get("headers")[header].split(" ", 1)[1].split(":", 2)
        self.assertEqual((kind, abs(int(at) - time.time()) < 60), ("state", True))
        self.assertNotRegex(payload, r'["\\\s]')
        return json.loads(unquote(payload))

    def test_a_change_travels_as_live_data_and_leaves_the_file_alone(self):
        self.chat("one", 'site "50%" \\ \u00e9', hours=30, closed=1)
        self.headers(H1="none", H2="none")
        first = self.widget()
        self.assertEqual(self.live("H1"), {k: v for k, v in first.items() if k != "at"})
        self.assertEqual(self.get("headers")["H2"], "none")
        f = self.home / ".config/cmux/sidebars/custom.js"
        os.utime(f, (1, 1))
        self.run_tool("filter", "active")
        self.run_tool("build")
        self.assertEqual((self.live("H1")["filter"], f.stat().st_mtime), ("active", 1))
        self.put(calls=[])
        self.run_tool("build")
        self.assertNotIn("set-progress", [c[0] for c in self.get("calls")])
        f.write_text(f.read_text().replace("const SETTINGS", "const  SETTINGS"))  # sidebar.js has changed since
        self.assertEqual(self.widget()["filter"], "active")

    def test_the_state_keeps_off_headers_in_use_and_falls_back_to_the_file(self):
        self.chat("one", "site-search")
        note = "0.00 notes:summary=x"
        self.headers(H1=note, H2="none")
        self.widget()
        self.assertEqual((self.get("headers")["H1"], self.live("H2")["filter"]), (note, "all"))
        self.put(headers={"H1": "none", "H2": self.get("headers")["H2"]})
        self.run_tool("build")
        self.assertEqual(self.get("headers")["H1"], "none")  # it stays where it is
        self.put(headers={"H1": note, "H2": "0.40 Building"})
        self.run_tool("filter", "active")
        w = self.widget()
        self.assertEqual((w["filter"], abs(w["at"] - time.time()) < 60), ("active", True))
        self.assertEqual(self.get("headers"), {"H1": note, "H2": "0.40 Building"})

    def test_uninstall_takes_the_state_off_the_header(self):
        self.headers(H1="none")
        self.widget()
        self.run_tool("uninstall", tool=self.clone()[1])
        self.assertEqual(self.get("headers")["H1"], "none")

    def test_the_same_state_comes_from_the_records_when_cmux_refuses(self):
        self.chat("lead", "site")
        self.chat("old", "site-old", hours=3)
        before = self.widget()
        self.put(refuse=True)
        self.assertEqual(self.widget(), before)
        self.assertEqual((self.dir / "last-build").read_text(), "cmux does not answer")

    def test_the_sidebars_commands(self):
        self.chat("one", "site-search")
        self.put(progress="0.00 notes:last=9&summary=x")
        w = self.widget()
        tool = str(self.home / ".local/bin/cmux-sidebar")
        self.assertEqual((w["groupChat"], w["dismiss"], w["close"], w["filterCmd"]), tuple(tool + c for c in (" chat", " dismiss", " row-close", " filter")))
        self.run_tool("dismiss", "W-one")
        self.assertEqual(self.get("progress"), "0.00 notes:last=9")
        self.run_tool("row-close", "W-one")
        self.assertIn(["workspace", "close", "W-one", "--force"], self.get("calls"))
        self.assertTrue(self.record("one")["closed"])

    def started(self, *args):
        """What `chat ARGS` would run as claude, and where."""
        fake = self.home / "claude"
        fake.write_text('#!/bin/sh\npwd\nprintf "%s\\n" "$@"\n')
        fake.chmod(0o755)
        self.env.update(CMUX_SIDEBAR_CLAUDE=str(fake), SHELL="/bin/bash")
        return self.run_tool("chat", *args, stdin="\n").stdout.split("\n")

    def test_a_chat_starts_another_with_its_task(self):
        work = self.home / "work"
        work.mkdir()
        self.chat("one", "site-menu", dir=str(work))
        self.as_chat("one")
        text = 'From the person: "add a \'search\' box"\n$HOME `x`'
        self.assertIn("no chat runs in it yet", self.run_tool("start", "Site Search", "-", stdin=text).stdout)
        row = self.opened()[-1]
        self.assertEqual((row["title"], row["group_id"], row["focus"]), ("site-search", "workspace_group:0", False))
        args = shlex.split(row["initial_command"])[2:]
        out = self.started(*args)
        self.assertEqual(out[0], str(work))
        prompt = "\n".join(out[1:])
        self.assertIn("The chat `site-menu` started you", prompt)
        self.assertIn(text, prompt)
        self.assertIn("site-menu started site-search: From the person", (self.dir / "groups/site.log").read_text())
        self.run_tool("start", "site-far", "--dir", str(self.home), "x")
        self.assertEqual(self.started(*shlex.split(self.opened()[-1]["initial_command"])[2:])[0], str(self.home))

    def test_start_refuses_what_belongs_elsewhere(self):
        self.rules(groups=[{"name": "Site", "coordinator": True}, {"name": "Docs", "coordinator": True}], orchestrator=True)
        self.chat("one", "site-menu")
        self.chat("two", "site-search")
        self.as_chat("one")
        for args, why in ((("site-search",), "tell --to site-search"), (("site",), "taken for a coordinator"), (("orchestrator",), "taken for a coordinator"),
                          (("docs-api", "--group", "Docs"), "tell --to docs"), (("site-x", "--dir", "/nowhere"), "no such folder")):
            self.assertIn(why, self.fails("start", *args, "x"))
        self.assertIn("starts no chats itself", self.fails("start", "site-x", "--group", "orchestrator", "x"))
        self.assertIn("needs a name and a task", self.fails("start", "site-x", "-"))
        self.assertEqual(self.opened(), [])

    def test_a_group_s_chats_start_and_resume_where_they_belong(self):
        work, site = self.home / "work", self.home / "site-main"
        work.mkdir()
        site.mkdir()
        self.chat("shut", "site-shut", hours=30, closed=1, dir=str(work))
        self.assertEqual(self.started("--resume", "shut", "Site")[:3], [str(work), "--resume", "shut"])
        self.assertIn(["workspace-action", "--workspace", "W1", "--action", "rename", "--title", "site-shut"], self.get("calls"))
        self.assertEqual(self.started("Site")[0], str(work))  # where its last chat was
        self.rules(groups=[{"name": "Site", "coordinator": True, "paths": [str(self.home / "site*")]}])
        out = self.started("--coordinator", "Site")
        self.assertEqual(out[0], str(site))
        self.assertIn("You are the coordinator of the group Site", out[1])
        self.assertIn("already open, or", self.started("--resume", "nope", "Site")[0])
        self.run_tool("reopen", "site-shut")
        self.assertTrue(self.opened()[-1]["initial_command"].endswith("chat --resume shut Site"))
        self.assertIn("no closed chat", self.fails("reopen", "site-search"))
        self.put(groups=[])  # cmux drops a group with its last chat
        self.assertEqual(self.run_tool("ensure").stdout, "")
        self.run_tool("reopen", "site-shut")
        self.assertEqual(list(self.members()), ["Site"])


class Installing(Case):
    def test_orchestrate_installs_and_uninstall_takes_back_only_that(self):
        settings = self.home / ".claude/settings.json"
        settings.parent.mkdir()
        mine = {"model": "opus", "hooks": {"Stop": [{"hooks": [{"type": "command", "command": "mine"}]}]}}
        settings.write_text(json.dumps(mine))
        self.rules(groups=[{"name": "Site", "coordinator": True}])
        d, tool = self.clone()
        self.run_tool("install", "--orchestrate", tool=tool)
        s = json.loads(settings.read_text())["hooks"]
        self.assertEqual(sorted(s), ["SessionEnd", "SessionStart", "Stop", "UserPromptSubmit"])
        self.assertFalse(s["SessionEnd"][0]["hooks"][0]["async"])
        agent = self.home / "Library/LaunchAgents/com.cmux-sidebar.build.plist"
        self.assertEqual(subprocess.run(["plutil", "-lint", str(agent)], capture_output=True).returncode, 0)
        self.assertIn("bootstrap gui/%d %s" % (os.getuid(), agent), (self.home / "launchctl.log").read_text())
        built = self.home / ".config/cmux/sidebars/custom.js"
        self.assertIn('"filterCmd"', built.read_text())
        # A plain install later, as `update` runs it, keeps the state and does not reload the agent.
        self.run_tool("install", tool=tool)
        self.assertIn('"filterCmd"', built.read_text())
        self.assertEqual((self.home / "launchctl.log").read_text().count("bootstrap"), 1)
        self.assertIn("ok   sidebar installed", self.run_tool("doctor", tool=tool).stdout)
        whole = json.loads(settings.read_text())  # as if tidied by hand: one entry for theirs and ours
        whole["hooks"]["Stop"] = [{"hooks": [h for e in whole["hooks"]["Stop"] for h in e["hooks"]]}]
        settings.write_text(json.dumps(whole))
        board = self.home / ".local/state/cmux-sidebar/groups/site.md"
        board.parent.mkdir(parents=True, exist_ok=True)
        board.write_text("board")
        self.run_tool("uninstall", tool=tool)
        self.assertEqual(json.loads(settings.read_text()), mine)
        for gone in (agent, built, self.home / ".local/bin/cmux-sidebar", self.home / ".claude/skills/cmux-sidebar", d / ".git/hooks/pre-push"):
            self.assertFalse(gone.exists() or gone.is_symlink(), gone)
        self.assertTrue(board.exists() and (self.home / ".config/cmux-sidebar/groups.json").exists())
        self.assertNotIn("removed", self.run_tool("uninstall", tool=tool).stdout)  # nothing left that is ours

    def test_tips_compile_once_restart_when_new_and_go_with_uninstall(self):
        d, tool = self.clone()
        swiftc = self.home / "swiftc"
        swiftc.write_text('#!/bin/sh\necho built >> "$HOME/swiftc.log"\nfor out; do :; done\n[ -e "$HOME/broken" ] && { echo "no such module" >&2; exit 1; }\necho program > "$out"\n')
        swiftc.chmod(0o755)
        self.env["CMUX_SIDEBAR_SWIFTC"] = str(swiftc)
        agent, program = self.home / "Library/LaunchAgents/com.cmux-sidebar.tips.plist", self.home / ".local/libexec/cmux-sidebar-tips"
        built = lambda: (self.home / "swiftc.log").read_text().count("built")
        starts = lambda: (self.home / "launchctl.log").read_text().count("bootstrap")
        self.run_tool("install", tool=tool)
        self.assertFalse(agent.exists())
        self.assertIn("Accessibility", self.run_tool("install", "--skill-only", "--tips", tool=tool).stdout)
        self.assertEqual(plistlib.loads(agent.read_bytes())["ProgramArguments"], [str(program)])
        self.assertEqual((built(), starts()), (1, 1))
        # `update` installs without the flag: the tips stay, and an unchanged source keeps its build and its permission.
        self.assertNotIn("Accessibility", self.run_tool("install", tool=tool).stdout)
        self.assertEqual((built(), starts()), (1, 1))
        self.assertIn("ok   tooltips running and current", self.run_tool("doctor", tool=tool).stdout)
        source = d / "tips/main.swift"
        source.write_text(source.read_text() + "// new\n")
        self.assertIn("no   tooltips running and current", self.run_tool("doctor", tool=tool).stdout)
        (self.home / "broken").touch()
        self.assertIn("no such module", self.run_tool("install", ok=False, tool=tool).stderr)
        self.assertEqual(program.read_text(), "program\n")  # the old one still runs
        (self.home / "broken").unlink()
        self.run_tool("install", tool=tool)
        self.assertEqual((built(), starts()), (3, 2))
        self.run_tool("uninstall", tool=tool)
        self.assertFalse(agent.exists() or program.exists())


if __name__ == "__main__":
    unittest.main()
