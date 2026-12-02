#!/bin/bash
# Characterises scripts/prune-repo-artifacts.sh against fixture repos (never touches real clones).
# shellcheck disable=SC2329  # fns are called via check()
set -uo pipefail

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/scripts/prune-repo-artifacts.sh"
FIX=$(mktemp -d)
trap 'chmod -R u+w "$FIX" 2>/dev/null; rm -rf "$FIX"' EXIT
export HOME="/home" XDG_CONFIG_HOME="/home/.config" GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0
unset GIT_CONFIG_GLOBAL
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
mkdir -p "$HOME"
ROOT=$FIX/root
R=$ROOT/repo

# A dirty repo with ignored artifacts, an ignored .env, a TRACKED node_modules,
# and a worktree that has its own ignored .venv.
git init -q -b main "$R"
printf '.venv/\n__pycache__/\n.env\nnode_modules/\n' >"$R/.gitignore"
mkdir -p "$R/vendored/node_modules/pkg"; echo keep >"$R/vendored/node_modules/pkg/index.js"
git -C "$R" add -f .gitignore vendored
git -C "$R" commit -q -m init
mkdir -p "$R/.venv/lib" "$R/src/__pycache__" "$R/web/node_modules/x"
head -c 2097152 /dev/zero >"$R/.venv/lib/big.so"
echo c >"$R/src/__pycache__/m.pyc"
echo secret >"$R/.env"
echo wip >"$R/untracked.txt" # dirty tree must not stop the sweep
git -C "$R" worktree add -q -b wt "$R/.worktrees/wt"
mkdir -p "$R/.worktrees/wt/.venv"; echo v >"$R/.worktrees/wt/.venv/pyvenv.cfg"
# .venv that is NOT ignored (tracked) must survive
mkdir -p "$R/tracked/.venv"; echo t >"$R/tracked/.venv/keep"
git -C "$R" add -f tracked; git -C "$R" commit -q -m tracked-venv
# A plain directory (no git) is never touched
mkdir -p "$ROOT/plain/.venv"; echo p >"$ROOT/plain/.venv/x"

fail=0
check() { if "${@:2}"; then echo "ok   $1"; else echo "FAIL $1"; fail=1; fi; }

dry=$("$SCRIPT" "$ROOT" 2>&1)
check "dry run lists the ignored .venv"      bash -c "rg -q -F -- '$R/.venv' <<<\"\$0\"" "$dry"
check "dry run deletes nothing"              test -f "$R/.venv/lib/big.so"
check "dry run prints a DRY total"           bash -c "rg -q '^total: .*dry run' <<<\"\$0\"" "$dry"

"$SCRIPT" --apply "$ROOT" >"$FIX/apply.out" 2>&1
check "apply removes ignored .venv"          test ! -e "$R/.venv"
check "apply removes ignored __pycache__"    test ! -e "$R/src/__pycache__"
check "apply removes ignored node_modules"   test ! -e "$R/web/node_modules"
check "apply sweeps worktree .venv"          test ! -e "$R/.worktrees/wt/.venv"
check "apply keeps ignored .env"             test -f "$R/.env"
check "apply keeps untracked work"           test -f "$R/untracked.txt"
check "apply keeps tracked node_modules"     test -f "$R/vendored/node_modules/pkg/index.js"
check "apply keeps tracked .venv"            test -f "$R/tracked/.venv/keep"
check "apply never touches non-git dirs"     test -f "$ROOT/plain/.venv/x"

# Unremovable dirs (e.g. root-owned from a container) are reported, not fatal
mkdir -p "$R/.venv/locked"; echo l >"$R/.venv/locked/f"; chmod a-w "$R/.venv/locked"
"$SCRIPT" --apply "$ROOT" >"$FIX/locked.out" 2>&1; rc=$?
check "unremovable dir does not fail the run" test "$rc" -eq 0
check "unremovable dir is reported once"      bash -c "[ \$(rg -c '^SKIP' '$FIX/locked.out') -eq 1 ]"
check "no per-file rm noise"                  bash -c "! rg -q 'cannot remove' '$FIX/locked.out'"

exit $fail
