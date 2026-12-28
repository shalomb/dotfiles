#!/bin/bash
# AGENT_CONTEXT: live check of the host agents in the pi sandbox (ADR-018). Unlike test-*.sh
#   it uses YOUR ssh keys, gpg key and tmux server, the network and the deployed pi().
# ARCHITECTURE: a stub `pi` (no model call) runs a probe inside the sandbox; the probe writes
#   name=value lines to a file, which this script compares with what the host sees.
# DESIGN_PATTERN: run by hand (make test-pi-sandbox-live), so not named test-*.sh. The stdout of
#   pi() stays on the terminal, because the launcher only asks for a locked key's passphrase there.
#
# Usage: live-agents.sh [policy.yaml]   (default: the deployed policy)
#   LIVE_SSH_HOST  ssh host to log in to besides GitHub (default: mac)
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
SSH_HOST="${LIVE_SSH_HOST:-mac}"
SKILL="$HOME/.pi/agent/skills/tmux-remote-control/scripts/tmux-list.sh"
for tool in bwrap socat ssh gpg tmux jq; do
  command -v "$tool" >/dev/null || { echo "FAIL: required tool missing: $tool" >&2; exit 1; }
done

unset PI_SANDBOX PI_SANDBOX_POLICY PI_PROFILE PI_CODING_AGENT_DIR
[[ -z "${1:-}" ]] || { PI_SANDBOX_POLICY="$(realpath -e "$1")" || exit 1; export PI_SANDBOX_POLICY; }

FAILS=0
# check <name> <actual> <expected glob> : an empty expected value never passes
check() {
  # shellcheck disable=SC2053 # the glob match is intended
  if [[ -n "$3" && "$2" == $3 ]]; then echo "ok   - $1"; else
    echo "FAIL - $1 (got: ${2:-nothing})"; FAILS=$((FAILS + 1))
  fi
}
result() { grep -m1 "^$1=" "$T/out" 2>/dev/null | cut -d= -f2-; }

T="$(mktemp -d "$HERE/.tmp.XXXXXX")"
trap 'rm -rf "$T"' EXIT
mkdir "$T/bin"
printf '#!/bin/bash\nexec bash "$@"\n' >"$T/bin/pi"
chmod +x "$T/bin/pi"

cat >"$T/probe.sh" <<'PROBE'
exec >"$1/out"
last() { tail -n 1 | tr -d '\r'; }
SSH=(timeout 30 ssh -o BatchMode=yes -o ConnectTimeout=10)
[[ -S /tmp/.pi-proxy.sock ]] && echo sandboxed=yes
echo "github=$("${SSH[@]}" -T git@github.com 2>&1 | last)"
echo "host=$("${SSH[@]}" "$2" 'echo LOGIN_OK' 2>&1 | last)"
echo "gpg=$(echo t | timeout 30 gpg -q --batch --clearsign 2>&1 | grep -x -e '-----BEGIN PGP SIGNATURE-----')"
echo "tmux=$(tmux display -p '#{pid}' 2>&1 | last)"
echo "panes=$(timeout 30 "$3" 2>/dev/null | jq -r '.[].pane_id' 2>/dev/null | sort | tr '\n' ' ')"
PROBE

server="$(tmux display -p '#{pid}' 2>/dev/null)"
pane="$(tmux list-panes -a -F '#{pane_id}' 2>/dev/null | head -n 1)"

(
  cd "$HERE" || exit 1
  export PI_NO_LIMITS=1 PATH="$T/bin:$PATH" # without the memory scope pi() takes `pi` from PATH
  # shellcheck source=/dev/null
  source "$HOME/.config/bash/enabled/pi.sh"
  pi "$T/probe.sh" "$T" "$SSH_HOST" "$SKILL"
)
check "pi() started" "$?" 0
check "the probe ran inside the sandbox" "$(result sandboxed)" yes
check "ssh logs in to GitHub" "$(result github)" "*successfully authenticated*"
check "ssh logs in to $SSH_HOST" "$(result host)" LOGIN_OK
check "gpg signs" "$(result gpg)" "-----BEGIN PGP SIGNATURE-----"
check "tmux reaches the host's server" "$(result tmux)" "$server"
check "the tmux skill lists the host's panes" " $(result panes)" "${pane:+* $pane *}"

if ((FAILS)); then echo "$FAILS failure(s)"; exit 1; fi
echo PASS
