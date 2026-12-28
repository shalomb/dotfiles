#!/bin/bash
# Hard gate on the host: with the global hooks dir active, a push of unsigned commits is
# refused, signed pushes work, and a repo's own hooks still run (ADR-018). Uses an isolated
# HOME and a throwaway signing key.
set -u
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
FAILS=0
# check <name> <command...> : passes when the command succeeds
check() { local name="$1"; shift; if "$@"; then echo "ok   - $name"; else echo "FAIL - $name"; FAILS=$((FAILS + 1)); fi; }
finish() { ((FAILS == 0)) && { echo PASS; exit 0; }; echo "$FAILS failure(s)"; exit 1; }

T="$(mktemp -d /tmp/pushgate.XXXXXX)" # short: gpg-agent sockets have a path limit
cleanup() { gpgconf --kill gpg-agent 2>/dev/null; rm -rf "$T"; }
trap cleanup EXIT
export HOME="$T/home" GNUPGHOME="$T/gnupg" GIT_CONFIG_NOSYSTEM=1
unset XDG_CONFIG_HOME GIT_DIR GIT_WORK_TREE
mkdir -p "$HOME"; mkdir -m 700 "$GNUPGHOME"
gpg -q --batch --pinentry-mode loopback --passphrase '' --quick-gen-key "t <t@t>" ed25519 sign never 2>/dev/null \
  || { echo "FAIL: cannot create throwaway gpg key" >&2; exit 1; }
SIGNKEY="$(gpg --list-secret-keys --with-colons 2>/dev/null | awk -F: '/^fpr/{print $10; exit}')"
git init -q "$T/repo"
git -C "$T/repo" config user.email t@t
git -C "$T/repo" config user.name t
git -C "$T/repo" config user.signingkey "$SIGNKEY"
git -C "$T/repo" config commit.gpgsign true
git -C "$T/repo" commit -q --allow-empty -m init

HOOKS="$REPO_ROOT/.config/git/global-hooks"
cat >"$T/gitconfig" <<CFG
[core]
	hooksPath = $HOOKS
CFG
export GIT_CONFIG_GLOBAL="$T/gitconfig"
git init -q --bare "$T/remote.git"
git -C "$T/repo" remote add origin "$T/remote.git"
push() { git -C "$T/repo" push -q origin HEAD:refs/heads/main 2>"$T/push.err"; }

check "control: signed history pushes" push
git -C "$T/repo" -c commit.gpgsign=false commit -q --allow-empty -m unsigned
check "unsigned commit: push refused" eval '! push'
check "refusal names the problem" grep -q "without a valid signature" "$T/push.err"
check "remote untouched" test "$(git -C "$T/remote.git" rev-parse main)" != "$(git -C "$T/repo" rev-parse HEAD)"
# a forged remote-tracking ref must not make an unsigned commit count as published
git -C "$T/repo" update-ref refs/remotes/origin/forged HEAD
check "forged remote-tracking ref: push still refused" eval '! push'
check "forged ref: refusal names the problem" grep -q "without a valid signature" "$T/push.err"
git -C "$T/repo" update-ref -d refs/remotes/origin/forged
git -C "$T/repo" commit -q --allow-empty --amend --no-edit -S
check "after signing: push works" push
git -C "$T/repo" push -q origin HEAD:refs/heads/gone
check "branch deletion is not gated" git -C "$T/repo" push -q origin :refs/heads/gone

# the repo's own pre-push hook still runs, and can still veto
printf '#!/bin/sh\necho REPO_HOOK_RAN >&2\nexit 1\n' >"$T/repo/.git/hooks/pre-push"
chmod +x "$T/repo/.git/hooks/pre-push"
git -C "$T/repo" commit -q --allow-empty -m next
check "repo hook veto respected" eval '! push'
check "repo hook ran" grep -q REPO_HOOK_RAN "$T/push.err"
rm "$T/repo/.git/hooks/pre-push"
printf '#!/bin/sh\necho x > "$(git rev-parse --git-dir)/commit-msg-ran"\n' >"$T/repo/.git/hooks/commit-msg"
chmod +x "$T/repo/.git/hooks/commit-msg"
git -C "$T/repo" commit -q --allow-empty -m viahook
check "other repo hooks still chained" test -e "$T/repo/.git/commit-msg-ran"

# The tracked git config ships the setting together with the hooks it points at.
mkdir -p "$HOME/.config/git"
cp -r "$HOOKS" "$HOME/.config/git/global-hooks"
configured="$(git config --file "$REPO_ROOT/.config/git/config" --type=path core.hooksPath)"
check "tracked config sets core.hooksPath" test -n "$configured"
check "it points at the shipped hooks dir" test "$configured" = "$HOME/.config/git/global-hooks"
check "pre-push dispatcher is there and executable" test -x "$configured/pre-push"
# Machine-specific settings live in an untracked config.local, so an export cannot drop them.
cp "$REPO_ROOT/.config/git/config" "$HOME/.config/git/config"
deployed() { env -u GIT_CONFIG_GLOBAL git config --global --includes "$@"; }
check "config works without config.local" test "$(deployed --get user.name)" = "Shalom Bhooshi"
printf '[gpg]\n\tprogram = /local/gpg\n' >"$HOME/.config/git/config.local"
check "config.local is read" test "$(deployed --get gpg.program)" = /local/gpg

# The dotfiles repo sets its own hooks dir; its pre-push applies the same gate.
printf '[core]\n\thooksPath = %s\n' "$REPO_ROOT/.config/git/hooks" >"$T/gitconfig"
# fixture commits: this repo's pre-commit expects the dotfiles checkout, so use an empty hooks dir
git -C "$T/repo" -c core.hooksPath=/dev/null -c commit.gpgsign=false commit -q --allow-empty -m dotfiles-unsigned
check "dotfiles hooks dir: unsigned push refused" eval '! push'
check "dotfiles hooks dir: refusal names the problem" grep -q "without a valid signature" "$T/push.err"
git -C "$T/repo" -c core.hooksPath=/dev/null commit -q --allow-empty --amend --no-edit -S
check "dotfiles hooks dir: signed push works" push
finish
