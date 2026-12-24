#!/bin/bash
# AGENT_CONTEXT: decides how _pi_run is sandboxed (ADR-018). Sets PI_SANDBOX_CMD,
#   the command prefix for the real pi. Policy + bwrap live in ./pi-sandbox-exec.
# DESIGN_PATTERN: fail closed; only the literal PI_SANDBOX=off disables, loudly.

_PI_SANDBOX_EXEC="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/pi-sandbox-exec"

_pi_sandbox_cmd() {
  PI_SANDBOX_CMD=()
  _pi_signing_strict || return 1
  if [[ "${PI_SANDBOX:-}" == off ]]; then
    if [[ "$_PI_SIGNING_STRICT" == 1 ]]; then
      echo "pi sandbox: PI_SANDBOX=off refused: the remote requires signed commits (see above)." >&2
      return 1
    fi
    echo "WARNING: PI_SANDBOX=off - pi runs UNSANDBOXED: it can write anywhere, read your secrets and use any network." >&2
    return 0
  fi
  [[ -x "$_PI_SANDBOX_EXEC" ]] || {
    echo "pi sandbox: launcher missing: $_PI_SANDBOX_EXEC (not starting pi)" >&2
    return 1
  }
  PI_SANDBOX_CMD=(env "PI_SIGNING_STRICT=$_PI_SIGNING_STRICT" "$_PI_SANDBOX_EXEC")
}

# _pi_signing_remote_state: prints required | none | unknown for the current branch and the
# default branch on GitHub (rulesets and classic branch protection). Runs on the host with
# the user's gh login; nothing here reaches the sandbox. none = no GitHub remote to ask.
_pi_signing_remote_state() {
  local url owner repo branch default b out rc state=none
  url="$(git remote get-url origin 2>/dev/null)" || { echo none; return; }
  [[ "$url" =~ github\.com[:/]+([^/]+)/([^/]+)$ ]] || { echo none; return; }
  owner="${BASH_REMATCH[1]}"
  repo="${BASH_REMATCH[2]%.git}"
  command -v gh >/dev/null && command -v jq >/dev/null || { echo unknown; return; }
  default="$(timeout 20 gh api "repos/$owner/$repo" 2>/dev/null | jq -er .default_branch)" || { echo unknown; return; }
  branch="$(git symbolic-ref -q --short HEAD 2>/dev/null)"
  for b in "$default" ${branch:+"$branch"}; do
    out="$(timeout 20 gh api "repos/$owner/$repo/rules/branches/$b" 2>&1)" || { echo unknown; return; }
    if jq -e 'map(select(.type == "required_signatures")) | length > 0' >/dev/null 2>&1 <<<"$out"; then
      echo required
      return
    fi
    out="$(timeout 20 gh api "repos/$owner/$repo/branches/$b/protection/required_signatures" 2>&1)" && rc=0 || rc=$?
    if ((rc == 0)); then
      jq -e '.enabled == true' >/dev/null 2>&1 <<<"$out" && { echo required; return; }
    elif [[ "$out" != *"HTTP 404"* ]]; then
      state=unknown
    fi
  done
  echo "$state"
}

# _pi_signing_strict: sets _PI_SIGNING_STRICT=1 when the remote requires signatures, or
# cannot be asked: then it returns 1 and pi does not start (PI_SIGNING_ASSUME=off skips that).
_pi_signing_strict() {
  _PI_SIGNING_STRICT=0
  local state
  state="$(_pi_signing_remote_state)"
  case "$state" in
    required)
      _PI_SIGNING_STRICT=1
      echo "pi sandbox: this repo's remote requires signed commits: signing, sandbox and quarantine cannot be turned off." >&2
      ;;
    unknown)
      if [[ "${PI_SIGNING_ASSUME:-}" == off ]]; then
        echo "pi sandbox: could not ask GitHub whether signatures are required; PI_SIGNING_ASSUME=off: using the default policy." >&2
      else
        echo "pi sandbox: could not ask GitHub whether this remote requires signed commits (gh missing, offline or no access); failing closed, not starting pi. Set PI_SIGNING_ASSUME=off to launch with the default policy." >&2
        return 1
      fi
      ;;
  esac
  return 0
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
  [[ -n "$before" ]] || return 0
  [[ "${PI_SIGNING_QUARANTINE:-}" != off || "${_PI_SIGNING_STRICT:-0}" == 1 ]] || return 0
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
