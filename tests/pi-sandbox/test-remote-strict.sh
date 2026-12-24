#!/bin/bash
# Where the GitHub remote requires signatures, pi() is strict: no unsandboxed run, no
# signing opt-out, no quarantine opt-out. If the remote cannot be asked, it fails closed.
source "$(dirname "$0")/lib.sh"
command -v jq >/dev/null || { echo "FAIL: jq missing" >&2; exit 1; }

# gh stub: answers from GH_* variables. GH_FAIL=1 simulates an outage.
cat >"$T/bin/gh" <<'STUB'
#!/bin/bash
[[ "${GH_FAIL:-}" == 1 ]] && { echo "gh: Service Unavailable (HTTP 503)" >&2; exit 1; }
case "$2" in
  repos/o/r) echo '{"default_branch":"main"}' ;;
  repos/o/r/rules/branches/*) echo "${GH_RULES:-[]}" ;;
  repos/o/r/branches/*/protection/required_signatures)
    if [[ -n "${GH_PROT:-}" ]]; then echo "$GH_PROT"; else echo "gh: Branch not protected (HTTP 404)" >&2; exit 1; fi ;;
  *) echo "gh: Not Found (HTTP 404)" >&2; exit 1 ;;
esac
STUB
chmod +x "$T/bin/gh"
git -C "$T/repo" remote add origin https://github.com/o/r.git

run() { sandboxed "$T/repo" "echo RAN"; }

# --- not required
run
check "not required: runs" has RAN
check "not required: no strict note" lacks "requires signed commits"
PI_SANDBOX=off run
check "not required: PI_SANDBOX=off still allowed" has RAN

# --- required by a ruleset
export GH_RULES='[{"type":"deletion"},{"type":"required_signatures"}]'
run
check "ruleset: runs sandboxed" has RAN
check "ruleset: says it is strict" has "requires signed commits"
PI_SANDBOX=off run
check "ruleset: PI_SANDBOX=off refused" test $RC -ne 0
check "ruleset: probe never ran" lacks RAN
check "ruleset: refusal explains" has "requires signed commits"
yq '.signing.required = false' "$REPO_ROOT/.config/pi-sandbox/policy.yaml" >"$T/nosign.yaml"
PI_SANDBOX_POLICY="$T/nosign.yaml" run
check "ruleset: signing opt-out refused" test $RC -ne 0
check "ruleset: opt-out probe never ran" lacks RAN
before="$(git -C "$T/repo" rev-parse HEAD)"
PI_SIGNING_QUARANTINE=off sandboxed "$T/repo" "$(command -v git) -c commit.gpgsign=false commit -q --allow-empty -m bypass"
check "ruleset: quarantine opt-out ignored" test "$(git -C "$T/repo" rev-parse HEAD)" = "$before"
unset GH_RULES

# --- remote URL spellings that still point at GitHub
export GH_RULES='[{"type":"required_signatures"}]'
for url in https://github.com/o/r/ git@github.com:o/r.git ssh://git@github.com/o/r.git git@github-work:o/r.git; do
  git -C "$T/repo" remote set-url origin "$url"
  PI_SANDBOX=off run
  check "ruleset via $url: PI_SANDBOX=off refused" test $RC -ne 0
done
GH_FAIL=1 PI_SANDBOX=off run
check "github-like alias, outage: fails closed" test $RC -ne 0
git -C "$T/repo" remote set-url origin https://gitlab.com/o/r.git
GH_FAIL=1 run
check "other forge: default policy" has RAN
git -C "$T/repo" remote set-url origin https://github.com/o/r.git
unset GH_RULES

# --- required by classic branch protection
export GH_PROT='{"url":"x","enabled":true}'
PI_SANDBOX=off run
check "protection: PI_SANDBOX=off refused" test $RC -ne 0
unset GH_PROT

# --- remote cannot be asked: fail closed
export GH_FAIL=1
run
check "outage: refused (fail closed)" test $RC -ne 0
check "outage: probe never ran" lacks RAN
check "outage: names the override" has PI_SIGNING_ASSUME=off
PI_SIGNING_ASSUME=off run
check "outage: PI_SIGNING_ASSUME=off allows the default policy" has RAN
unset GH_FAIL
mv "$T/bin/gh" "$T/gh.away"
PATH="$T/bin:/usr/bin:/bin" run
mv "$T/gh.away" "$T/bin/gh"
check "no gh at all: refused" test $RC -ne 0

# --- nothing to ask
git -C "$T/repo" remote set-url origin /srv/github-mirror.git
GH_FAIL=1 run
check "non-GitHub remote: default policy" has RAN
git -C "$T/repo" remote remove origin
GH_FAIL=1 run
check "no remote: default policy" has RAN
finish
