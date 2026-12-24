# shellcheck shell=bash
# Shared harness: drives the real pi() from this worktree with a stub `pi` that runs a
# probe script inside the sandbox. Isolated HOME, stub and probe live under
# tests/pi-sandbox/.tmp.*, or under ~/.cache when the checkout is in a directory the
# sandbox replaces with a private tmpfs. Missing tools FAIL, never skip.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
REPO_ROOT="$(cd "$HERE/../.." && pwd -P)"
for tool in bwrap socat python3 git yq curl gpg gpgconf; do
  command -v "$tool" >/dev/null || { echo "FAIL: required tool missing: $tool" >&2; exit 1; }
done

FAILS=0
ok() { echo "ok   - $1"; }
bad() { echo "FAIL - $1"; FAILS=$((FAILS + 1)); }
# check <name> <command...> : passes when the command succeeds
check() { local name="$1"; shift; if "$@"; then ok "$name"; else bad "$name"; fi; }
has() { grep -qF -- "$1" <<<"$OUT"; }
lacks() { ! grep -qE -- "$1" <<<"$OUT"; }
finish() {
  [[ $FAILS -eq 0 ]] && { echo PASS; exit 0; }
  echo "$FAILS failure(s)"; exit 1
}

BASE="$HERE"
case "$HERE/" in
  /tmp/* | /run/* | /var/tmp/*)
    BASE="$(realpath -m "${XDG_CACHE_HOME:-$HOME/.cache}")"
    mkdir -p "$BASE"
    ;;
esac
T="$(mktemp -d "$BASE/.tmp.XXXXXX")"
PIDS=()
SHORT="$(mktemp -d /tmp/pisb.XXXXXX)"
cleanup() {
  [[ ${#PIDS[@]} -eq 0 ]] || kill "${PIDS[@]}" 2>/dev/null
  GNUPGHOME="$SHORT/gnupg" gpgconf --kill gpg-agent 2>/dev/null
  rm -rf "$T" "$SHORT"
}
trap cleanup EXIT

export HOME="$T/home"
mkdir -p "$HOME/.pi/agent/sessions" "$T/bin" "$HOME/.local/bin"
echo CANARY_shared_auth >"$HOME/.pi/agent/auth.json"
echo '{}' >"$HOME/.pi/agent/settings.json"
unset PI_PROFILE PI_CODING_AGENT_DIR PI_SANDBOX PI_SANDBOX_POLICY PI_FORCE_TTY
unset XDG_CONFIG_HOME XDG_CACHE_HOME XDG_DATA_HOME XDG_STATE_HOME GIT_DIR GIT_WORK_TREE
unset PASSWORD_STORE_DIR SSH_AUTH_SOCK TMUX_TMPDIR
# Throwaway signing key and agent: the sandbox requires a signing bridge (ADR-018).
export GNUPGHOME="$SHORT/gnupg"
mkdir -m 700 "$GNUPGHOME"
gpg -q --batch --pinentry-mode loopback --passphrase '' --quick-gen-key "t <t@t>" ed25519 sign never 2>/dev/null \
  || { echo "FAIL: cannot create throwaway gpg key" >&2; exit 1; }
SIGNKEY="$(gpg --list-secret-keys --with-colons 2>/dev/null | awk -F: '/^fpr/{print $10; exit}')"
export GIT_CONFIG_NOSYSTEM=1 PI_NO_LIMITS=1
printf '#!/bin/bash\necho STUB_RAN\nexec bash "$@"\n' >"$T/bin/pi"
chmod +x "$T/bin/pi"
export PATH="$T/bin:$PATH"

make_repo() {
  git init -q "$1"
  git -C "$1" config user.email t@t
  git -C "$1" config user.name t
  git -C "$1" config user.signingkey "$SIGNKEY"
  git -C "$1" config commit.gpgsign true
  git -C "$1" commit -q --allow-empty -m init
}
make_repo "$T/repo"
make_repo "$T/other"
echo other-content >"$T/other/file"

# sandboxed <cwd> <probe-script-text> : run probe through pi(); sets OUT and RC
sandboxed() {
  printf '%s\n' "$2" >"$T/probe.sh"
  OUT="$(cd "$1" && source "$REPO_ROOT/.config/bash/enabled/pi.sh" && pi "$T/probe.sh" 2>&1)"
  RC=$?
}
