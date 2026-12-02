#!/usr/bin/env bash
# Sweep regenerable, gitignored build/env dirs (.venv, node_modules, __pycache__,
# ...) from every git repo and worktree under the given roots.
#
# Safe on dirty trees: a dir is only removed when `git check-ignore` says it is
# ignored, so tracked dirs with the same name survive, and only the allowlisted
# names are ever touched (never .env, *.tfvars, logs). Dry run by default.
#
# usage: prune-repo-artifacts.sh [--apply] ROOT...
set -uo pipefail

NAMES='^(\.venv|venv|node_modules|__pycache__|\.pytest_cache|\.mypy_cache|\.ruff_cache|\.test-results|\.tox)$'
apply=0
[ "${1:-}" = "--apply" ] && { apply=1; shift; }
[ $# -gt 0 ] || { echo "usage: $0 [--apply] ROOT..." >&2; exit 2; }

total=0 skipped=0
sweep_repo() { # sweep_repo <worktree-dir>
  local repo=$1 d kb
  while IFS= read -r d; do
    git -C "$repo" check-ignore -q "$d" 2>/dev/null || continue
    kb=$(du -sk "$d" 2>/dev/null | cut -f1)
    if [ "$apply" = 1 ]; then
      if ! rm -rf "$d" 2>/dev/null; then
        echo "SKIP $d (not removable; owned by $(stat -c %U "$d" 2>/dev/null || echo ?))"
        skipped=$((skipped + 1))
        continue
      fi
    fi
    printf '%8s MB  %s\n' "$((kb / 1024))" "$d"
    total=$((total + kb))
  done < <(fd -H -I -t d --prune "$NAMES" "$repo" -E .git 2>/dev/null)
}

# Every worktree has its own .git (dir or file); depth-limited so we never crawl
# into the artifacts themselves.
while IFS= read -r g; do
  sweep_repo "$(dirname "$g")"
done < <(fd -H -I --max-depth 4 --prune '^\.git$' "$@" 2>/dev/null)

mode=$([ "$apply" = 1 ] && echo applied || echo "dry run, APPLY=1 to delete")
echo "total: $((total / 1024)) MB ($mode); skipped: $skipped"
