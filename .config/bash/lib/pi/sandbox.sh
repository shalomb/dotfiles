#!/bin/bash
# AGENT_CONTEXT: decides how _pi_run is sandboxed (ADR-018). Sets PI_SANDBOX_CMD,
#   the command prefix for the real pi. Policy + bwrap live in ./pi-sandbox-exec.
# DESIGN_PATTERN: fail closed; only the literal PI_SANDBOX=off disables, loudly.

_PI_SANDBOX_EXEC="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/pi-sandbox-exec"

_pi_sandbox_cmd() {
  PI_SANDBOX_CMD=()
  if [[ "${PI_SANDBOX:-}" == off ]]; then
    echo "WARNING: PI_SANDBOX=off - pi runs UNSANDBOXED: it can write anywhere, read your secrets and use any network." >&2
    return 0
  fi
  [[ -x "$_PI_SANDBOX_EXEC" ]] || {
    echo "pi sandbox: launcher missing: $_PI_SANDBOX_EXEC (not starting pi)" >&2
    return 1
  }
  PI_SANDBOX_CMD=("$_PI_SANDBOX_EXEC")
}

# _pi_verify_signed <commit-before>: host-side check after a session. Every commit
# made since <commit-before> must carry a signature that is not bad, missing or
# unverifiable. Warns on stderr and returns 1 otherwise. Complements the sandbox
# wrapper, which cannot stop a call to the real git binary.
_pi_verify_signed() {
  local before="${1:-}" line bad=0
  [[ -n "$before" ]] || return 0
  while read -r sha status; do
    case "$status" in
      G | U) ;;
      *)
        echo "pi sandbox: WARNING: commit ${sha:0:10} is not validly signed (status $status)" >&2
        bad=1
        ;;
    esac
  done < <(git log --format='%H %G?' "$before..HEAD" 2>/dev/null)
  return "$bad"
}

# _pi_quarantine_unsigned <commit-before>: hard gate after a session. Keeps every commit
# since <commit-before> on refs/pi-quarantine/<branch>-<time> and rewinds the branch to
# just before the oldest one that is not validly signed. Needs a linear history on a
# checked-out branch; otherwise it only warns. PI_SIGNING_QUARANTINE=off disables it.
_pi_quarantine_unsigned() {
  local before="${1:-}" sha status bad="" branch ref
  [[ -n "$before" && "${PI_SIGNING_QUARANTINE:-}" != off ]] || return 0
  while read -r sha status; do
    case "$status" in G | U) ;; *) bad="$sha"; break ;; esac
  done < <(git log --reverse --format='%H %G?' "$before..HEAD" 2>/dev/null)
  [[ -n "$bad" ]] || return 0
  branch="$(git symbolic-ref -q --short HEAD)" || { echo "pi sandbox: detached HEAD: unsigned commits left in place" >&2; return 1; }
  if ! git merge-base --is-ancestor "$before" HEAD || [[ -n "$(git rev-list --merges "$before..HEAD")" ]]; then
    echo "pi sandbox: history is not linear since the session start: unsigned commits left in place" >&2
    return 1
  fi
  ref="refs/pi-quarantine/${branch}-$(date +%s)"
  git update-ref "$ref" HEAD || return 1
  if git reset -q --keep "$bad^"; then
    echo "pi sandbox: unsigned commits moved to $ref; $branch rewound to $(git rev-parse --short HEAD)" >&2
  else
    echo "pi sandbox: could not rewind $branch (local changes in the way); commits kept at $ref and on the branch" >&2
    return 1
  fi
}
