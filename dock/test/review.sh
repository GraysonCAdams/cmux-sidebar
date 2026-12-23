#!/bin/bash
# The review bell, end to end: a scratch viewer (port 47395) and a stand-in Claude chat under dtach.
# Clearing one of its two shown pictures must run nothing; clearing the last must run
# `cmux-group.sh reviewed` (a stand-in) once. Touches no live chat, viewer or workspace.
set -u
cd "$(dirname "$0")/.."
T=$(mktemp -d /tmp/rb.XXXX); mkdir -p "$T/home/.claude/hooks" "$T/claude-sessions" "$T/state/chats"
printf '#!/bin/sh\n{ echo "$1|$CMUX_GROUP_NAME|$(cat)"; } >> "%s/got"\n' "$T" > "$T/home/.claude/hooks/cmux-group.sh"
chmod +x "$T/home/.claude/hooks/cmux-group.sh"
ln -s /bin/sleep "$T/claude"
dtach -n "$T/claude-sessions/app-1" -E -z "$T/claude" 60
sleep 0.5; pid=$(pgrep -f "^$T/claude 60" | head -1)
export HOME=$T/home XDG_RUNTIME_DIR=$T CMUX_ATTENTION_PORT=47395 CMUX_ATTENTION_STATE_DIR=$T/state CMUX_ATTENTION_CMUX_BIN=/usr/bin/true
show() { printf '{"tool":"image","title":"t%s","media":{"path":"/x"},"n":%s,"id":"#%s","thread":%s,"at":1}' "$1" "$1" "$1" "$1"; }
printf '{"key":"claude:s1","agent":"claude","sessionId":"s1","cwd":"/repo","agentPid":%s,"pins":[],"shows":[%s,%s],"dseq":0,"aseq":0,"sseq":2,"step":0,"hold":0,"isIdle":true,"prompts":0,"hasPinned":false,"createdAt":1,"updatedAt":%s000}' \
  "$pid" "$(show 1)" "$(show 2)" "$(date +%s)" > "$T/state/chats/claude_s1.json"
node --no-warnings src/cli.ts serve > "$T/log" 2>&1 & viewer=$!
trap 'kill $viewer 2>/dev/null; pkill -f "dtach -n $T/"; rm -rf "$T"' EXIT
for _ in $(seq 1 40); do curl -sf "http://127.0.0.1:47395/api/state" >/dev/null && break; sleep 0.1; done
clear() { curl -s -X POST -H "content-type: application/json" -H "x-ca-token: $(cat "$T/state/token" 2>/dev/null)" \
  -d "{\"items\":[{\"chat\":\"claude:s1\",\"thread\":$1}]}" http://127.0.0.1:47395/api/dismiss; sleep 1; }
fail=0
r=$(clear 1); [ -e "$T/got" ] && { echo "FAIL: ran with a picture left: $(cat "$T/got")"; fail=1; }
r=$r$(clear 2); r=$r$(clear 2)
want='reviewed|app-1|{"session_id":"s1","cwd":"/repo","idle":true}'
[ "$(cat "$T/got" 2>/dev/null)" = "$want" ] || { echo "FAIL: got '$(cat "$T/got" 2>/dev/null)' ($r) $(tail -3 "$T/log")"; fail=1; }
[ $fail = 0 ] && echo "ok: the bell ends once, when the last picture is cleared"
exit $fail
