#!/bin/bash
# State pi needs: a derived ~/.claude.json with two identity fields only, and a writable session registry.
source "$(dirname "$0")/lib.sh"

cat >"$HOME/.claude.json" <<'JSON'
{"userID":"user-123","primaryApiKey":"CANARY_key","mcpServers":{"x":{"env":{"T":"CANARY_mcp"}}},
 "history":["CANARY_history"],
 "oauthAccount":{"accountUuid":"uuid-456","accessToken":"CANARY_token","emailAddress":"CANARY_mail"}}
JSON
echo '{"oauthAccount":{"accessToken":"CANARY_backup"}}' >"$HOME/.claude.json.backup"
cp "$HOME/.claude.json" "$T/claude.orig"
mkdir -p "$HOME/.local/state/other"

probe="
python3 -c 'import json,os; print(\"STUB\", json.dumps(json.load(open(os.path.expanduser(\"~/.claude.json\"))), sort_keys=True))'
cat '$HOME/.claude.json' '$HOME/.claude.json.backup'
echo x > '$HOME/.claude.json' && echo W_CLAUDE
reg=\"\${XDG_STATE_HOME:-\$HOME/.local/state}/pi-registry\"
echo x > \"\$reg/registry.db\" && echo W_REGISTRY
echo x > '$HOME/.local/state/other/new' && echo W_STATE_OTHER
true
"
sandboxed "$T/repo" "$probe"
check "probe ran" test $RC -eq 0
check "stub has exactly the two fields" has 'STUB {"oauthAccount": {"accountUuid": "uuid-456"}, "userID": "user-123"}'
check "no other claude.json content" lacks CANARY
check "stub is read-only" lacks W_CLAUDE
check "real claude.json untouched" cmp -s "$HOME/.claude.json" "$T/claude.orig"
check "control: registry writable (created if missing)" grep -qx x "$HOME/.local/state/pi-registry/registry.db"
check "sibling state dir not writable" test ! -e "$HOME/.local/state/other/new"

XDG_STATE_HOME="$HOME/xdg" sandboxed "$T/repo" "$probe"
check "XDG_STATE_HOME registry writable" grep -qx x "$HOME/xdg/pi-registry/registry.db"

# unusable real file: pi still starts, gets no stub, one warning
unusable() { # <name>
  sandboxed "$T/repo" "cat '$HOME/.claude.json'; echo DONE"
  check "$1: pi still runs" test $RC -eq 0 -a -n "$(grep -x DONE <<<"$OUT")"
  check "$1: warns once" test "$(grep -c 'pi sandbox:.*claude.json' <<<"$OUT")" -eq 1
  check "$1: no content leaked" lacks CANARY
}
echo '{"userID":"CANARY_broken' >"$HOME/.claude.json"; unusable "malformed"
echo '{"userID":"u","oauthAccount":{"accountUuid":{"t":"CANARY_nested"}}}' >"$HOME/.claude.json"; unusable "non-string field"
rm "$HOME/.claude.json"; unusable "missing"
# agent-skills state (/goal, todo, scratch notes, handoffs) lives in ~/.cache/agent-skills:
# the skills must be able to create their directories there, and nowhere else in ~/.cache.
mkdir -p "$HOME/.cache/agent-skills" "$HOME/.cache/other"
sandboxed "$T/repo" "
mkdir -p \"\$HOME/.cache/agent-skills/todos/some-repo/locks\" && echo x > \"\$HOME/.cache/agent-skills/todos/some-repo/locks/l\" && echo W_TODOS
mkdir -p \"\$HOME/.cache/other/new\" && echo W_CACHE_OTHER
true"
check "agent-skills cache: directories can be created" has W_TODOS
check "agent-skills cache: write reaches the host" test -f "$HOME/.cache/agent-skills/todos/some-repo/locks/l"
check "sibling cache dir not writable" test ! -e "$HOME/.cache/other/new"

finish
