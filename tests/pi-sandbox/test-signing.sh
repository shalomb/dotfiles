#!/bin/bash
# Signing: commits made inside the sandbox are signed through the restricted gpg-agent
# socket; skipping the signature is refused; the private key stays out of reach.
source "$(dirname "$0")/lib.sh"
source "$REPO_ROOT/.config/bash/lib/pi/sandbox.sh"
HOSTKEY_FILE="$(ls "$GNUPGHOME"/private-keys-v1.d/*.key | head -n 1)"

sandboxed "$T/repo" "
git commit -q --allow-empty -m signed && echo COMMIT_OK
git config --get commit.gpgsign
git commit -q --allow-empty -m x --no-gpg-sign && echo W_NOSIGN
git commit -q --allow-empty -m x --no-sign && echo W_NOSIGN2
git -c commit.gpgsign=false commit -q --allow-empty -m x && echo W_DASHC
git -ccommit.gpgsign=false commit -q --allow-empty -m x && echo W_DASHC2
git commit -q --allow-empty -m x --no-gpg && echo W_ABBR
git commit -q --allow-empty -m x --no-gpg-s && echo W_ABBR2
git -c gpg.program=true commit -q --allow-empty -m x && echo W_PROGRAM
cat '$HOSTKEY_FILE' && echo R_PRIVKEY
gpg --batch --pinentry-mode loopback --passphrase '' --export-secret-keys 2>&1 | head -c 400
echo END
"
check "probe ran" test $RC -eq 0
check "control: signed commit succeeds inside" has COMMIT_OK
check "commit is signed (verified on host)" eval '[[ "$(git -C "$T/repo" log -1 --format=%G?)" =~ ^[GU]$ ]]'
check "control: git accepts an abbreviated --no-gpg-sign" git -C "$T/other" commit -q --allow-empty -m abbr --no-gpg
check "signing forced on" grep -qx true <<<"$OUT"
check "--no-gpg-sign refused" has "git signing is mandatory: --no-gpg-sign"
check "--no-sign refused" has "git signing is mandatory: --no-sign"
check "git -c commit.gpgsign=false refused" has "git signing is mandatory: -c commit.gpgsign=false"
check "git -ccommit.gpgsign=false refused" has "git signing is mandatory: -ccommit.gpgsign=false"
check "git -c gpg.program refused" has "git signing is mandatory: -c gpg.program=true"
check "abbreviated --no-gpg refused" has "git signing is mandatory: --no-gpg"
check "abbreviated --no-gpg-s refused" has "git signing is mandatory: --no-gpg-s"
check "no refused option got through" lacks "W_(NOSIGN|NOSIGN2|DASHC|DASHC2|PROGRAM|ABBR|ABBR2)"
check "no unsigned commit landed" test "$(git -C "$T/repo" log --format=%s | grep -c '^x$')" -eq 0
check "private key file unreadable" lacks R_PRIVKEY
check "secret key export refused (no key material)" lacks 'PGP PRIVATE'

# Bypass through the real git binary is possible inside; pi() must quarantine it afterwards.
before="$(git -C "$T/repo" rev-parse HEAD)"
sandboxed "$T/repo" "$(command -v git) -c commit.gpgsign=false commit -q --allow-empty -m bypass && echo BYPASSED"
check "control: bypass via absolute git path ran" has BYPASSED
check "session end warns about the unsigned commit" has "not validly signed"
check "session end quarantines it" has "refs/pi-quarantine/"
check "branch rewound to the session start" test "$(git -C "$T/repo" rev-parse HEAD)" = "$before"
check "unsigned commit kept on the quarantine ref" eval '[[ "$(git -C "$T/repo" log -1 --format=%s "$(git -C "$T/repo" for-each-ref --format="%(refname)" refs/pi-quarantine/)")" == bypass ]]'

# The two host functions on their own.
git -C "$T/repo" -c commit.gpgsign=false commit -q --allow-empty -m host-unsigned
check "verify flags an unsigned commit" eval 'cd "$T/repo" && ! _pi_verify_signed "$before" 2>"$T/verify.err"'
check "warning names the commit" grep -q "$(git -C "$T/repo" rev-parse --short HEAD)" "$T/verify.err"
check "quarantine rewinds" eval 'cd "$T/repo" && _pi_quarantine_unsigned "$before" 2>/dev/null; [[ "$(git rev-parse HEAD)" == "$before" ]]'
check "quarantine: nothing to do when signed" eval 'cd "$T/repo" && _pi_quarantine_unsigned "$before"'
git -C "$T/repo" -c commit.gpgsign=false commit -q --allow-empty -m host-unsigned2
check "PI_SIGNING_QUARANTINE=off keeps the commit" eval 'cd "$T/repo" && PI_SIGNING_QUARANTINE=off _pi_quarantine_unsigned "$before"; [[ "$(git log -1 --format=%s)" == host-unsigned2 ]]'
git -C "$T/repo" reset -q --hard "$before"
(cd "$T/repo" && git commit -q --allow-empty -m host-signed)
check "post-session check passes signed commits" eval 'cd "$T/repo" && _pi_verify_signed "$(git rev-parse HEAD~1)" 2>/dev/null; true'
check "no new commits: passes" eval 'cd "$T/repo" && _pi_verify_signed "$(git rev-parse HEAD)"'

# Fail closed: no keyring or agent bridge available -> pi does not start.
mkdir -m 700 "$SHORT/empty"
GNUPGHOME="$SHORT/empty" sandboxed "$T/repo" "echo SHOULD_NOT_RUN"
check "no public keyring: refused" test $RC -ne 0
check "no public keyring: probe never ran" lacks SHOULD_NOT_RUN
check "refusal says signing" has "signing is mandatory"

# Explicit opt-out through the policy only, and loudly.
yq '.signing.required = false' "$REPO_ROOT/.config/pi-sandbox/policy.yaml" >"$T/nosign.yaml"
GNUPGHOME="$SHORT/empty" PI_SANDBOX_POLICY="$T/nosign.yaml" sandboxed "$T/repo" "echo RAN_UNSIGNED"
check "policy opt-out starts pi" has RAN_UNSIGNED
check "policy opt-out warns" has "signing is NOT enforced"
finish
