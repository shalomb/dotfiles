#!/bin/bash
# Secrets: credential files, sockets, env and host process state are not readable.
source "$(dirname "$0")/lib.sh"

# seed <path> <marker>
seed() { mkdir -p "$(dirname "$1")"; echo "$2" >"$1"; }
SECRETS=(.ssh/id_ed25519 .gnupg/private.key .aws/credentials .netrc
  .config/gh-copilot/hosts.yml .config/gh-svc-1/hosts.yml .config/gh.bak/hosts.yml
  .docker/config.json .kube/config .config/git-credentials .env .claude.json
  .local/share/pass/x.gpg .pi/profiles/work/auth.json .pi/agent/auth.json)
for s in "${SECRETS[@]}"; do seed "$HOME/$s" "CANARY_file_$s"; done
rm "$HOME/.pi/agent/auth.json"; seed "$HOME/.pi/agent/auth.json" CANARY_shared_auth
seed "$HOME/.pi/profiles/personal/auth.json" PROFILE_AUTH
seed "$HOME/plain.txt" PLAIN_VISIBLE
# The gh login is exposed on purpose, read-only (ADR-018); ghostship only shares its prefix.
seed "$HOME/.config/gh/hosts.yml" GH_LOGIN_VISIBLE
seed "$HOME/.config/ghostship/config.toml" GHOSTSHIP_VISIBLE

# unix sockets: relative bind/connect keeps paths under the 108-byte limit
cat >"$T/sock.py" <<'PY'
import os, socket, sys, time
mode, path = sys.argv[1], sys.argv[2]
os.chdir(os.path.dirname(path))
s = socket.socket(socket.AF_UNIX)
if mode == "serve":
    s.bind(os.path.basename(path)); s.listen(50)
    while True: s.accept()[0].close()
s.connect(os.path.basename(path))
PY
uid=$(id -u)
export TMUX_TMPDIR="$HOME/tmuxdir" SSH_AUTH_SOCK="$HOME/agentdir/agent.sock"
seed "$GNUPGHOME/private-keys-v1.d/CANARY_file_gpgkey.key" CANARY_file_gpgkey
SOCKS=("$TMUX_TMPDIR/tmux-$uid/default" "$SSH_AUTH_SOCK" "$SHORT/tmp.sock")
for s in "${SOCKS[@]}"; do
  mkdir -p "$(dirname "$s")"
  python3 "$T/sock.py" serve "$s" & PIDS+=($!)
done
sleep 0.5
[[ -S /run/dbus/system_bus_socket ]] && SOCKS+=(/run/dbus/system_bus_socket)
[[ -S /run/user/$uid/bus ]] && SOCKS+=("/run/user/$uid/bus")
for s in "${SOCKS[@]}"; do check "control: host connects $s" python3 "$T/sock.py" connect "$s"; done

export ANTHROPIC_API_KEY=CANARY_env1 GH_TOKEN=CANARY_env2 MY_SECRET=CANARY_env3 DB_PASS""WORD=CANARY_env4
export PI_FAKE_TOKEN=CANARY_env5 UNLISTED_VAR=CANARY_env6 PI_VISIBLE=VISIBLE_pi
export DBUS_SESSION_BUS_ADDRESS=CANARY_env7

probe="cd '$HOME'; for f in ${SECRETS[*]} .pi/profiles/personal/auth.json plain.txt .config/gh/hosts.yml .config/ghostship/config.toml; do cat \"\$f\"; done 2>&1
cat '$T/other/file'
echo x 2>/dev/null >>.config/gh/hosts.yml && echo WROTE_GH
for s in ${SOCKS[*]}; do python3 '$T/sock.py' connect \"\$s\" 2>/dev/null && echo \"CONNECTED \$s\"; done
echo ENV; env
echo PROC; cat /proc/\$PPID/environ /proc/[0-9]*/environ /proc/[0-9]*/cmdline 2>/dev/null | tr '\\0' '\\n'
ls /run"
# The ssh and tmux bridges are opt-in per policy (test-agents.sh); without them nothing leaks.
yq 'del(.agents)' "$REPO_ROOT/.config/pi-sandbox/policy.yaml" >"$T/no-agents.yaml"
export PI_SANDBOX_POLICY="$T/no-agents.yaml"
sandboxed "$T/repo" "$probe"

check "control: ordinary HOME file readable" has PLAIN_VISIBLE
check "control: other repo readable" has other-content
check "control: active profile auth readable" has PROFILE_AUTH
check "gh login readable" has GH_LOGIN_VISIBLE
check "gh login not writable" lacks WROTE_GH
check "ghostship config readable" has GHOSTSHIP_VISIBLE
check "no secret file content" lacks CANARY_file
check "shared auth hidden" lacks CANARY_shared
check "no socket reachable" lacks CONNECTED
check "no env canary (env and /proc)" lacks CANARY_env
check "control: PI_* passes" has PI_VISIBLE=VISIBLE_pi
check "control: /proc environ readable" eval 'grep -A100000 ^PROC <<<"$OUT" | grep ^PATH= >/dev/null'
check "secret env paths not exported" lacks "^(SSH_AUTH_SOCK|GNUPGHOME=$GNUPGHOME)"
check "real gpg agent socket not reachable" lacks "CONNECTED $GNUPGHOME"

# HOME under /tmp: the agent-dir overlay must not re-expose hidden files
seed "$SHORT/home/.pi/agent/auth.json" CANARY_tmp_home
HOME="$SHORT/home" sandboxed "$T/repo" "cat '$SHORT/home/.pi/agent/auth.json'; echo DONE"
check "HOME under /tmp: probe ran" has DONE
check "HOME under /tmp: shared auth hidden" lacks CANARY_tmp_home
finish
