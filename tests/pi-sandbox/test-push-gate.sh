#!/bin/bash
# Hard gate on the host: with the global hooks dir active, a push of unsigned commits is
# refused, signed pushes work, and a repo's own hooks still run. Not run inside the sandbox.
source "$(dirname "$0")/lib.sh"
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
# The dotfiles repo sets its own hooks dir; its pre-push applies the same gate.
printf '[core]\n\thooksPath = %s\n' "$REPO_ROOT/.config/git/hooks" >"$T/gitconfig"
# fixture commits: this repo's pre-commit expects the dotfiles checkout, so use an empty hooks dir
git -C "$T/repo" -c core.hooksPath=/dev/null -c commit.gpgsign=false commit -q --allow-empty -m dotfiles-unsigned
check "dotfiles hooks dir: unsigned push refused" eval '! push'
check "dotfiles hooks dir: refusal names the problem" grep -q "without a valid signature" "$T/push.err"
git -C "$T/repo" -c core.hooksPath=/dev/null commit -q --allow-empty --amend --no-edit -S
check "dotfiles hooks dir: signed push works" push
finish
