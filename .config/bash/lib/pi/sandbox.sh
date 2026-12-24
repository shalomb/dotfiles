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
