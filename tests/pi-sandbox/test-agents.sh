#!/bin/bash
# Host agents (ADR-018): ssh through ssh-agent and the proxy, the real tmux server, readable skills and slash commands.
source "$(dirname "$0")/lib.sh"
SSHD="$(command -v sshd || echo /usr/sbin/sshd)"
for tool in tmux ssh ssh-agent ssh-keygen "$SSHD"; do
  command -v "$tool" >/dev/null || { echo "FAIL: required tool missing: $tool" >&2; exit 1; }
done
uid=$(id -u)
POLICY="$REPO_ROOT/.config/pi-sandbox/policy.yaml"

# --- ssh: a throwaway agent and an unprivileged sshd on loopback
eval "$(ssh-agent -a "$SHORT/agent.sock")" >/dev/null; PIDS+=("$SSH_AGENT_PID")
ssh-keygen -q -t ed25519 -N '' -f "$SHORT/key"; ssh-keygen -q -t ed25519 -N '' -f "$SHORT/hostkey"
ssh-add -q "$SHORT/key" 2>/dev/null; cp "$SHORT/key.pub" "$SHORT/authorized"; rm "$SHORT/key"
PORT="$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')"
printf 'Port %s\nListenAddress 127.0.0.1\nHostKey %s\nAuthorizedKeysFile %s\nPidFile none\nStrictModes no\nUsePAM no\nPasswordAuthentication no\n' \
  "$PORT" "$SHORT/hostkey" "$SHORT/authorized" >"$SHORT/sshd.conf"
"$SSHD" -D -f "$SHORT/sshd.conf" 2>"$SHORT/sshd.log" & PIDS+=($!)

# --- tmux: a real server in its own socket directory
export TMUX_TMPDIR="$SHORT/tm"; mkdir -p "$TMUX_TMPDIR"
unset TMUX TMUX_PANE
tmux -f /dev/null new-session -d -s t -x 100 -y 20 'bash --norc'
tmux new-window -d -t t: 'bash --norc -c "sleep 300; :"'
IDLE="$(tmux display -p -t t:0 '#{pane_pid}')"; BUSY="$(tmux display -p -t t:1 '#{pane_pid}')"
export TMUX="$TMUX_TMPDIR/tmux-$uid/default,1,0" TMUX_PANE=%0
trap 'tmux kill-server 2>/dev/null; cleanup' EXIT
sleep 1

# --- skills: a link to a directory on a hidden path, as on this machine
mkdir -p "$HOME/share/skills/demo" "$HOME/share/private"
echo SKILL_VISIBLE >"$HOME/share/skills/demo/SKILL.md"; echo CANARY_share >"$HOME/share/private/x"
ln -s "$HOME/share/skills" "$HOME/.pi/agent/skills"
# Slash commands: per-file links into the skills repo's commands/pi, next to skills/
mkdir -p "$HOME/share/commands/pi/extensions" "$HOME/share/commands/other" "$HOME/.pi/agent/extensions"
echo COMMAND_VISIBLE >"$HOME/share/commands/pi/extensions/demo-command.ts"
echo CANARY_share >"$HOME/share/commands/other/x"
ln -s "$HOME/share/commands/pi/extensions/demo-command.ts" "$HOME/.pi/agent/extensions/demo-command.ts"

yq ".network.hosts += [\"*:$PORT\"] | .hide += [\"~/share\"]" "$POLICY" >"$T/on.yaml"
export PI_SANDBOX_POLICY="$T/on.yaml"
S="ssh -o BatchMode=yes -p $PORT"
sandboxed "$T/repo" "
echo \"keys=\$(ssh-add -l 2>&1)\"
echo \"unknown=\$($S 127.0.0.1 echo SSH_OK 2>&1 | tail -1 | tr -d '\r')\"
echo \"accepted=\$($S -o StrictHostKeyChecking=accept-new 127.0.0.1 echo SSH_OK 2>&1 | tail -1)\"
echo \"again=\$($S 127.0.0.1 echo SSH_OK 2>&1 | tail -1)\"
echo \"name=\$($S -o StrictHostKeyChecking=accept-new localhost echo SSH_OK 2>&1 | tail -1)\"
echo \"private=\$(cat ~$(id -un)/.ssh/id_* 2>/dev/null | grep -c PRIVATE)\"
echo \"web=\$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 --noproxy '' http://example.com/)\"
echo \"sessions=\$(tmux ls -F '#{session_name}' 2>&1)\"
echo \"pane=\$TMUX_PANE\"
tmux send-keys -t t:0 'echo from-\$((40+2))' Enter; sleep 1
echo \"screen=\$(tmux capture-pane -p -t t:0 | grep -x from-42)\"
pgrep -P $BUSY >/dev/null; echo \"busy=\$?\"
pgrep -P $IDLE >/dev/null; echo \"idle=\$?\"
sleep 5 & pgrep -P \$\$ >/dev/null; echo \"own=\$?\"
echo shared >/tmp/tmux-exec-state.$uid/pisb-test-\$\$ && echo STATE=\$\$
cat ~/.pi/agent/skills/demo/SKILL.md
echo x 2>/dev/null >~/.pi/agent/skills/demo/new && echo WROTE_SKILL
cat ~/.pi/agent/extensions/demo-command.ts
echo x 2>/dev/null >~/share/commands/pi/extensions/new && echo WROTE_COMMAND
cat ~/share/private/x ~/share/commands/other/x
true"
line() { grep "^$1=" <<<"$OUT"; }
check "probe ran" test $RC -eq 0
check "ssh-agent keys are listed" bash -c '[[ "$0" == *ED25519* ]]' "$(line keys)"
check "an unknown host key is not accepted silently" test "$(line unknown)" = "unknown=Host key verification failed."
check "ssh to an IP address works" test "$(line accepted)" = accepted=SSH_OK
check "an accepted host key is remembered for the session" test "$(line again)" = again=SSH_OK
check "ssh to a name works" test "$(line name)" = name=SSH_OK
check "private key files stay hidden" test "$(line private)" = private=0
check "the wildcard opens only its port" test "$(line web)" = web=403
check "the host's tmux sessions are visible" test "$(line sessions)" = sessions=t
check "pi knows its own pane" test "$(line pane)" = pane=%0
check "keys reach a host pane and its output is readable" test "$(line screen)" = screen=from-42
check "a busy pane looks busy" test "$(line busy)" = busy=0
check "an idle pane looks idle" test "$(line idle)" = idle=1
check "pgrep still works for processes inside" test "$(line own)" = own=0
STATE="/tmp/tmux-exec-state.$uid/pisb-test-$(grep -oP '^STATE=\K.*' <<<"$OUT")"
check "tmux-exec state files are shared with the pane" test "$(cat "$STATE" 2>/dev/null)" = shared
rm -f "$STATE"
check "skills on a hidden share are readable" has SKILL_VISIBLE
check "skills are not writable" lacks WROTE_SKILL
check "slash commands on a hidden share are readable" has COMMAND_VISIBLE
check "slash commands are not writable" lacks WROTE_COMMAND
check "the rest of the share stays hidden" lacks CANARY_share
check "shipped policy: ssh to any host" test "$(yq '.network.hosts | contains(["*:22"])' "$POLICY")" = true

yq 'del(.agents)' "$T/on.yaml" >"$T/off.yaml" 2>/dev/null
PI_SANDBOX_POLICY="$T/off.yaml" sandboxed "$T/repo" "ssh-add -l; tmux ls; echo \"env=\$SSH_AUTH_SOCK\$TMUX\"; echo DONE"
check "without 'agents': probe ran" has DONE
check "without 'agents': no ssh keys" lacks ED25519
check "without 'agents': no tmux" lacks '^t:'
check "without 'agents': no variables" test "$(line env)" = env=
finish
