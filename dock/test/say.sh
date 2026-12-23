#!/bin/bash
# Option sends end to end, without any real chat: a scratch viewer on port
# 47394 and a stand-in "chat" (tee under dtach, in the claude-sessions folder
# chat-say uses) that records what reaches its terminal.
#
#   test/say.sh            the checks below; exits 1 on any failure
#
# 1. A tapped option reaches the chat as "<ref> <key>" plus Enter.
# 2. After the chat ends, a send is refused, even once a new chat reuses its
#    dtach name, and nothing reaches the new chat.
# 2b. A delivered reply removes the pin: a second send is refused.
# 3. The check can fail: with chat-say swapped for /usr/bin/false the send
#    reports failure.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd)
D=${TMPDIR:-/tmp}/cmux-attention-say-test
export CMUX_ATTENTION_STATE_DIR=$D/state CMUX_ATTENTION_PORT=47394 CMUX_ATTENTION_CONFIG=$D/state/config.json CMUX_ATTENTION_AUTOOPEN=0
export PATH="$PATH:/opt/homebrew/bin"
unset CMUX_WORKSPACE_ID CMUX_SURFACE_ID
NAME=ca-saytest-$$
SOCK=${XDG_RUNTIME_DIR:-/tmp}/claude-sessions/$NAME
BASE=http://127.0.0.1:47394
fails=0
check() { if [ "$1" = 0 ]; then echo "PASS  $2"; else echo "FAIL  $2"; fails=$((fails + 1)); fi; }

viewer() { # [env...]: (re)start the scratch viewer
  "$ROOT/bin/cmux-attention" stop >/dev/null 2>&1
  env "$@" "$ROOT/bin/cmux-attention" serve >> "$D/viewer.log" 2>&1 &
  for _ in $(seq 30); do curl -sf "$BASE/api/health" >/dev/null && break; sleep 0.2; done
  TOKEN=$(cat "$D/state/token")
}
post() { curl -s -H "x-ca-token: $TOKEN" -H 'content-type: application/json' -d "$2" "$BASE$1"; }
chat() { # $1 log: start a stand-in chat on $SOCK; prints its pid
  dtach -n "$SOCK" -E -z /bin/bash --norc -c "stty -echo; exec tee $1 >/dev/null"
  sleep 0.5
  pgrep -f "tee $1" | head -1
}
end_chat() { pkill -f "dtach -n $SOCK"; pkill -f "tee $D/got"; sleep 0.3; rm -f "$SOCK"; }
pin() { # $1 pid $2 session
  post /api/tool "{\"name\":\"pin_item\",\"identity\":{\"agent\":\"claude\",\"agentPid\":$1,\"sessionId\":\"$2\"},\"args\":{\"kind\":\"decision\",\"topic\":\"say test\",\"question\":\"q\",\"body\":\"(a) Yes. (b) No.\"}}" >/dev/null
}
trap 'end_chat; "$ROOT/bin/cmux-attention" stop >/dev/null 2>&1' EXIT

rm -rf "$D"; mkdir -p "$D/state"
viewer

pid=$(chat "$D/got1.log"); pin "$pid" s1
r=$(post /api/say '{"chat":"claude:s1","pin":"D1","text":"a"}'); sleep 1.5
[[ $r == *'"ok":true'* && $(cat "$D/got1.log") == *'`1 a'* ]]; check $? "a tapped option reaches the chat as \`1 a ($r)"
r=$(post /api/say '{"chat":"claude:s1","pin":"D1","text":"b"}')
[[ $r == *'no longer open'* ]]; check $? "a delivered reply takes the pin off, so it cannot be sent twice ($r)"
pin "$pid" s1 # a second pin (D2), open for the ended-chat check

end_chat
pid2=$(chat "$D/got2.log")
r=$(post /api/say '{"chat":"claude:s1","pin":"D2","text":"a"}'); sleep 1.5
[[ $r == *'the chat has ended'* && ! -s $D/got2.log ]]; check $? "an ended chat's pin sends nothing, even to a new chat on its dtach name ($r)"

pin "$pid2" s2
viewer CMUX_ATTENTION_CHAT_SAY=/usr/bin/false
r=$(post /api/say '{"chat":"claude:s2","pin":"D1","text":"b"}')
[[ $r == *'"ok":false'* ]]; check $? "a failing chat-say is reported, not counted as sent ($r)"

exit $((fails > 0))
