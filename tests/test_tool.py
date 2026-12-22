"""skill/scripts/cmux-sidebar against a stand-in cmux and a temporary home folder."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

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
if a[:2] == ["workspace-group", "list"]: print(json.dumps({"groups": s["groups"]}))
elif a[:2] == ["workspace", "list"]: print(json.dumps({"workspaces": s["workspaces"]}))
elif a[:2] == ["workspace-group", "create"]:
    n = len(s["groups"]) + 1
    s["groups"].append({"name": opt("--name"), "ref": "workspace_group:%%d" %% n, "member_workspace_ids": [], "member_workspace_refs": []})
    print("OK workspace_group:%%d" %% n)
elif a[:2] == ["workspace-group", "add"]:
    next(g for g in s["groups"] if g["ref"] == opt("--group"))["member_workspace_ids"].append(opt("--workspace"))
elif a[0] == "sidebar-state": print("cwd=/x\\nprogress=" + s["progress"])
elif a[0] == "set-progress": s["progress"] = "0.00 " + opt("--label")
elif a[0] == "clear-progress": s["progress"] = "none"
elif a[0] == "sidebar": print("OK")
json.dump(s, open(path, "w"))
''' % sys.executable


class Tool(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home = Path(self.tmp.name).resolve()
        self.state = self.home / "state.json"
        self.put(groups=[], workspaces=[{"id": "W1", "ref": "workspace:1", "current_directory": str(self.home), "has_custom_title": False}], progress="none", calls=[])
        fake = self.home / "cmux"
        fake.write_text(FAKE)
        fake.chmod(0o755)
        self.env = {**os.environ, "HOME": str(self.home), "CMUX_SIDEBAR_CMUX": str(fake), "FAKE_STATE": str(self.state), "CMUX_WORKSPACE_ID": "W1"}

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

    def hook(self, **event):
        return self.run_tool("hook", stdin=json.dumps(event))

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
        self.run_tool("install", "--hooks")
        self.run_tool("install", "--hooks", tool=self.home / ".local/bin/cmux-sidebar")
        s = json.loads(settings.read_text())
        self.assertEqual(s["model"], "opus")
        self.assertEqual([h["command"] for e in s["hooks"]["Stop"] for h in e["hooks"]], ["mine", '"$HOME/.local/bin/cmux-sidebar" hook'])
        self.assertEqual(len(list(settings.parent.glob("settings.json.bak-*"))), 1)
        self.assertTrue((self.home / ".claude/skills/cmux-sidebar/SKILL.md").exists())
        self.assertEqual((self.home / ".config/cmux/sidebars/custom.js").read_text(), (REPO / "sidebar.js").read_text())
        self.assertNotIn("no   hooks", self.run_tool("doctor").stdout)

    def test_install_will_not_replace_a_generated_sidebar_or_a_foreign_link(self):
        f = self.home / ".config/cmux/sidebars/custom.js"
        f.parent.mkdir(parents=True)
        f.write_text('const WIDGET_STATE = {"tabs":{}}; // @widget-state\n')
        self.assertNotEqual(self.run_tool("install", ok=False).returncode, 0)
        self.assertIn("tabs", f.read_text())
        skill = self.home / ".claude/skills/cmux-sidebar"
        skill.unlink()
        skill.mkdir()
        self.assertNotEqual(self.run_tool("install", ok=False).returncode, 0)

    def test_check_stops_on_group_names_private_words_and_home_paths(self):
        d = self.home / "clone"
        subprocess.run(["git", "clone", "-q", str(REPO), str(d)], check=True)
        tool = d / "skill/scripts/cmux-sidebar"
        tool.parent.mkdir(parents=True, exist_ok=True)
        tool.write_text(TOOL.read_text())
        git = ["git", "-C", str(d), "-c", "user.name=t", "-c", "user.email=t@t"]
        subprocess.run([*git, "add", "-A"], check=True)
        subprocess.run([*git, "commit", "-qm", "base", "--allow-empty"], check=True)
        self.put(groups=[{"name": "Falcon"}, {"name": "Docs"}])
        self.rules(private_words=["Acme"], public_words=["Docs"])
        (d / "new.md").write_text("Docs are fine, falconry too\n")
        self.assertEqual(self.run_tool("check", "HEAD", tool=tool).returncode, 0)
        for bad in ("the falcon chat", "for ACME only", "see /Users" + "/someone/x"):
            (d / "new.md").write_text(bad + "\n")
            self.assertEqual(self.run_tool("check", "HEAD", tool=tool, ok=False).returncode, 1, bad)
        (d / "new.md").unlink()
        subprocess.run([*git, "commit", "-qm", "fix for Acme", "--allow-empty"], check=True)
        self.assertEqual(self.run_tool("check", "HEAD~1", tool=tool, ok=False).returncode, 1)


if __name__ == "__main__":
    unittest.main()
