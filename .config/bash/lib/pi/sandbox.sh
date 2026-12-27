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
  # Anything that names github (github.com, an ssh alias such as github-work) is asked.
  local host=""
  if [[ "$url" =~ ^[a-zA-Z+.-]+://([^/@]*@)?([^/:]+) ]]; then host="${BASH_REMATCH[2]}"
  elif [[ "$url" =~ ^([^/@]*@)?([^/:]+): ]]; then host="${BASH_REMATCH[2]}"; fi
  [[ "${host,,}" == *github* ]] || { echo none; return; }
  [[ "$url" =~ [:/]+([^/:]+)/([^/]+)/?$ ]] || { echo unknown; return; }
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

# _pi_refs_snapshot: sets _PI_REFS_BEFORE to the tips of all branches and tags. Call it
# at session start (as a local) so the gates below also see commits on other branches.
_pi_refs_snapshot() {
  _PI_REFS_BEFORE="$(git for-each-ref --format='%(objectname)' refs/heads refs/tags 2>/dev/null)" || _PI_REFS_BEFORE=""
  return 0
}

# _pi_published_tips: prints the branch tips that the configured remotes report themselves and
# that exist locally. refs/remotes/* is not used: the agent can forge it. When a remote has moved
# past what is here, its branches are fetched (objects only, no ref changes) so that older pulled
# commits are recognised. An unreachable remote adds nothing: its commits stay suspect.
_pi_published_tips() {
  local remote refs shas
  while read -r remote; do
    [[ -n "$remote" ]] || continue
    refs="$(GIT_TERMINAL_PROMPT=0 timeout 20 git ls-remote --heads "$remote" 2>/dev/null </dev/null)" || {
      echo "pi sandbox: could not ask remote $remote which commits it has: pulled commits may count as made in this session" >&2
      continue
    }
    shas="$(awk '{print $1}' <<<"$refs")"
    [[ -n "$shas" ]] || continue
    if git cat-file --batch-check <<<"$shas" | grep -q ' missing$'; then
      GIT_TERMINAL_PROMPT=0 timeout 60 git fetch -q --no-tags --no-write-fetch-head --no-auto-maintenance \
        --recurse-submodules=no --refmap= --stdin "$remote" >/dev/null 2>&1 < <(awk '{print $2}' <<<"$refs") ||
        echo "pi sandbox: could not fetch from $remote: pulled commits may count as made in this session" >&2
    fi
    git cat-file --batch-check <<<"$shas" | awk '$2 == "commit" {print $1}'
  done < <(git remote 2>/dev/null)
}

# _pi_new_commits <commit-before> [head]: prints "<sha> <%G?>" for every commit made since the
# session start and not already on a remote (only asked when a signature is not valid): on HEAD, and (with a snapshot, unless "head" is given) on any branch or tag. Returns 1 when
# git cannot answer, so a broken range is never mistaken for "nothing new".
_pi_new_commits() {
  local before="${1:-}" only_head="${2:-}" out sha
  local -a args=(HEAD) known=()
  git rev-parse --git-dir >/dev/null 2>&1 || return 0 # not in a repository: nothing to check
  git rev-parse -q --verify HEAD >/dev/null 2>&1 || args=()
  [[ -n "$before" ]] && known+=("$before")
  if [[ -n "${_PI_REFS_BEFORE+x}" && "$only_head" != head ]]; then
    args+=(--branches --tags)
    while read -r sha; do [[ -n "$sha" ]] && known+=("$sha"); done <<<"$_PI_REFS_BEFORE"
  fi
  ((${#args[@]})) || return 0
  out="$(git log --reverse --topo-order --format='%H %G?' "${args[@]}" ${known[@]:+--not "${known[@]}"} 2>/dev/null)" || return 1
  if grep -q ' [^GU]$' <<<"$out"; then
    while read -r sha; do [[ -n "$sha" ]] && known+=("$sha"); done < <(_pi_published_tips)
    out="$(git log --reverse --topo-order --format='%H %G?' "${args[@]}" ${known[@]:+--not "${known[@]}"} 2>/dev/null)" || return 1
  fi
  [[ -z "$out" ]] || printf '%s\n' "$out"
}

# _pi_verify_signed <commit-before>: host-side check after a session. Every commit
# made since the session start must carry a signature that is not bad, missing or
# unverifiable. Warns on stderr and returns 1 otherwise (also when git cannot tell).
# Complements the sandbox wrapper, which cannot stop a call to the real git binary.
_pi_verify_signed() {
  local sha status bad=0 commits
  commits="$(_pi_new_commits "${1:-}")" || {
    echo "pi sandbox: WARNING: cannot read the commits made in this session; signatures NOT verified" >&2
    return 1
  }
  while read -r sha status; do
    [[ -n "$sha" ]] || continue
    case "$status" in
      G | U) ;;
      *)
        echo "pi sandbox: WARNING: commit ${sha:0:10} is not validly signed (status $status)" >&2
        bad=1
        ;;
    esac
  done <<<"$commits"
  return "$bad"
}

# _pi_quarantine_unsigned <commit-before>: hard gate after a session. Keeps the checked-out
# branch on refs/pi-quarantine/<branch>-<time> and rewinds it to just before the oldest
# unsigned commit made in the session. A merge in the range, a detached HEAD or an unsigned
# root commit only warns (commits stay). Commits on other branches are only reported by
# _pi_verify_signed. PI_SIGNING_QUARANTINE=off disables it, except under a strict remote.
_pi_quarantine_unsigned() {
  local before="${1:-}" sha status bad="" branch ref commits
  [[ "${PI_SIGNING_QUARANTINE:-}" != off || "${_PI_SIGNING_STRICT:-0}" == 1 ]] || return 0
  commits="$(_pi_new_commits "$before" head)" || { echo "pi sandbox: cannot read the session's commits: nothing quarantined" >&2; return 1; }
  while read -r sha status; do
    [[ -n "$sha" ]] || continue
    case "$status" in G | U) ;; *) bad="$sha"; break ;; esac
  done <<<"$commits"
  [[ -n "$bad" ]] || return 0
  branch="$(git symbolic-ref -q --short HEAD)" || { echo "pi sandbox: detached HEAD: unsigned commits left in place" >&2; return 1; }
  git merge-base --is-ancestor "$bad" HEAD 2>/dev/null || {
    echo "pi sandbox: the unsigned commit is not on $branch (other branch or tag): left in place" >&2
    return 1
  }
  if [[ -n "$(git rev-list --merges "$bad..HEAD")" ]]; then
    echo "pi sandbox: merge commits after the first unsigned commit: left in place" >&2
    return 1
  fi
  git rev-parse -q --verify "$bad^" >/dev/null || { echo "pi sandbox: the unsigned commit is a root commit: left in place" >&2; return 1; }
  ref="refs/pi-quarantine/${branch}-$(date +%s)"
  git update-ref "$ref" HEAD || return 1
  if git reset -q --keep "$bad^"; then
    echo "pi sandbox: unsigned commits moved to $ref; $branch rewound to $(git rev-parse --short HEAD)" >&2
  else
    echo "pi sandbox: could not rewind $branch (local changes in the way); commits kept at $ref and on the branch" >&2
    return 1
  fi
}
