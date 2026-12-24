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
