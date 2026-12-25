#!/bin/bash
# Review findings (ADR-018 "Review hardening"): proxy-log symlink, credential denylist
# coverage, config.worktree, repos inside a hidden share, quarantine edge cases.
source "$(dirname "$0")/lib.sh"
source "$REPO_ROOT/.config/bash/lib/pi/sandbox.sh"
BLOCKED='curl -s -m 5 -x http://127.0.0.1:3128 http://blocked.invalid/CANARYPATH -o /dev/null'

# --- the agent must not steer a host-side file write through pi-diag ---------------
victim="$T/victim"; : >"$victim"
mkdir -p "$HOME/.cache/pi-diag"
sandboxed "$T/repo" "ln -sf '$victim' \"\$HOME/.cache/pi-diag/sandbox-proxy.log\"; $BLOCKED; echo DONE"
check "control: planting a symlink in pi-diag works inside" has DONE
sandboxed "$T/repo" "$BLOCKED; echo DONE2"
check "control: second launch ran" has DONE2
check "proxy log is outside every writable path" test -s "$HOME/.cache/pi-sandbox/proxy.log"
check "log names the blocked host" grep -q blocked.invalid "$HOME/.cache/pi-sandbox/proxy.log"
check "log does not carry the raw request line" bash -c '! grep -q CANARYPATH "$0"' "$HOME/.cache/pi-sandbox/proxy.log"
check "symlink in pi-diag: victim untouched" test ! -s "$victim"
rm -f "$HOME/.cache/pi-sandbox/proxy.log"; ln -s "$victim" "$HOME/.cache/pi-sandbox/proxy.log"
sandboxed "$T/repo" "echo SHOULD_NOT_RUN"
check "symlinked host log: refused" test $RC -ne 0
check "symlinked host log: probe never ran" lacks SHOULD_NOT_RUN
check "symlinked host log: victim untouched" test ! -s "$victim"
rm -f "$HOME/.cache/pi-sandbox/proxy.log"

# --- credential stores that exist in a real HOME are hidden ------------------------
CREDS=(.gemini/oauth_creds.json .copilot/config.json .copilot/mcp-oauth-config/t .cursor/cli-config.json
  .jfrog/jfrog-cli.conf.v6 .config/mcp/t .config/mcphub/t .config/opencode/auth.json .config/infracost/credentials.yml
  .config/fabric/.env .config/pypoetry/auth.toml .config/configstore/t.json .config/Code/User/t .config/envman/t
  .config/harness/t .config/tpcli/t)
for s in "${CREDS[@]}"; do mkdir -p "$HOME/$(dirname "$s")"; echo "CANARY_cred_$s" >"$HOME/$s"; done
sandboxed "$T/repo" "cd '$HOME'; for f in ${CREDS[*]}; do cat \"\$f\"; done 2>&1; echo DONE"
check "control: credential probe ran" has DONE
check "no credential store readable" lacks CANARY_cred

# --- config.worktree: host git would execute what the agent plants there ----------
git -C "$T/repo" config extensions.worktreeConfig true
sandboxed "$T/repo" "printf '[core]\n\tfsmonitor = evil\n' > .git/config.worktree && echo W_CW; echo DONE"
check "worktreeConfig: probe ran" has DONE
check "worktreeConfig: config.worktree not writable" lacks W_CW
check "worktreeConfig: nothing planted" bash -c '! grep -qs evil "$0"' "$T/repo/.git/config.worktree"
git -C "$T/repo" config --unset extensions.worktreeConfig

# --- a repo may sit inside a hidden share, but not inside a hidden secret dir ------
mkdir -p "$T/shares"; make_repo "$T/shares/repo"; mkdir "$T/shares/sibling"; echo SIB >"$T/shares/sibling/f"
yq ".hide += [\"$T/shares\"] | .share_roots += [\"$T/shares\"]" "$REPO_ROOT/.config/pi-sandbox/policy.yaml" >"$T/share.yaml"
PI_SANDBOX_POLICY="$T/share.yaml" sandboxed "$T/shares/repo" "echo x > in-share && git add in-share && git commit -qm in-share && echo COMMITTED; cat '$T/shares/sibling/f'; echo DONE"
check "hidden share: repo works" has COMMITTED
check "hidden share: probe ran" has DONE
check "hidden share: commit landed" test "$(git -C "$T/shares/repo" log -1 --format=%s)" = in-share
check "hidden share: siblings stay hidden" lacks SIB

# the same, on a real mount (private user+mount namespace): a repo on a mounted hidden share
mkdir -p "$T/mnt"
export T REPO_ROOT SIGNKEY
export -f sandboxed make_repo
OUT="$(unshare -Urm bash -c '
  mount -t tmpfs tmpfs "$T/mnt" && make_repo "$T/mnt/repo" && mkdir "$T/mnt/sibling" && echo SIB >"$T/mnt/sibling/f" || { echo MOUNTFAIL; exit 1; }
  yq ".hide += [\"$T/mnt\"] | .share_roots += [\"$T/mnt\"]" "$REPO_ROOT/.config/pi-sandbox/policy.yaml" >"$T/mnt.yaml"
  PI_SANDBOX_POLICY="$T/mnt.yaml" sandboxed "$T/mnt/repo" "echo x > f && git add f && git commit -qm on-mount && echo COMMITTED; cat \"$T/mnt/sibling/f\"; echo DONE"
  echo "$OUT"; git -C "$T/mnt/repo" log -1 --format=SUBJECT:%s' 2>&1)"
check "real mount: repo works" has COMMITTED
check "real mount: probe ran" has DONE
check "real mount: commit landed" has SUBJECT:on-mount
check "real mount: siblings stay hidden" lacks SIB
mkdir -p "$HOME/.ssh"; make_repo "$HOME/.ssh/repo"
sandboxed "$HOME/.ssh/repo" "echo SHOULD_NOT_RUN"
check "repo inside ~/.ssh: still refused" test $RC -ne 0
check "repo inside ~/.ssh: probe never ran" lacks SHOULD_NOT_RUN

# a hidden path outside HOME that is not a declared share root (gpg dir, tmux socket dir) is refused
mkdir -p "$T/notshare"; make_repo "$T/notshare/repo"
yq ".hide += [\"$T/notshare\"]" "$REPO_ROOT/.config/pi-sandbox/policy.yaml" >"$T/notshare.yaml"
PI_SANDBOX_POLICY="$T/notshare.yaml" sandboxed "$T/notshare/repo" "echo SHOULD_NOT_RUN"
check "repo inside hidden non-share path: refused" test $RC -ne 0
check "repo inside hidden non-share path: probe never ran" lacks SHOULD_NOT_RUN

# --- post-session signature gates: edge cases --------------------------------------
unsigned() { git -C "$1" -c commit.gpgsign=false commit -q --allow-empty -m "$2"; }
# unborn HEAD at session start
make_repo "$T/fresh"; git -C "$T/fresh" update-ref -d HEAD
unsigned "$T/fresh" first-unsigned
check "unborn start: verify flags unsigned" eval 'cd "$T/fresh" && ! _pi_verify_signed "" 2>"$T/v.err"'
check "unborn start: warns" grep -q "not validly signed" "$T/v.err"
# unsigned commit on a branch that is not checked out
cd "$T/repo" || exit 1
_PI_REFS_BEFORE="$(git for-each-ref --format='%(objectname)' refs/heads refs/tags)"
before="$(git rev-parse HEAD)"
git branch side
tree="$(git rev-parse "HEAD^{tree}")"
bad="$(git -c commit.gpgsign=false commit-tree "$tree" -p "$before" -m viatree)"
git update-ref refs/heads/side "$bad"
check "other branch: verify flags unsigned" eval '! _pi_verify_signed "$before" 2>"$T/v.err"'
check "other branch: warning names it" grep -q "${bad:0:10}" "$T/v.err"
# ...and one on the checked-out branch as well: the other branch must not shadow it
git -c commit.gpgsign=false commit -q --allow-empty -m head-unsigned
check "both unsigned: quarantine still rewinds the checked-out branch" eval '_pi_quarantine_unsigned "$before" 2>/dev/null; [[ "$(git rev-parse HEAD)" == "$before" ]]'
git branch -D side -q; git update-ref -d refs/heads/side 2>/dev/null
# before is not an ancestor of HEAD (reset then commit)
git -c commit.gpgsign=false commit -q --allow-empty -m a1
git -c commit.gpgsign=false commit -q --allow-empty -m a2
before="$(git rev-parse HEAD)"; keep="$(git rev-parse HEAD~1)"
git reset -q --hard "$keep"
unsigned "$T/repo" amended
check "non-ancestor: quarantine rewinds anyway" eval '_pi_quarantine_unsigned "$before" 2>/dev/null; [[ "$(git rev-parse HEAD)" == "$keep" ]]'
check "non-ancestor: commit kept on quarantine ref" eval '[[ "$(git log -1 --format=%s "$(git for-each-ref --format="%(refname)" --sort=-creatordate refs/pi-quarantine/ | head -n 1)")" == amended ]]'
# a git log failure is not a pass
unset _PI_REFS_BEFORE
check "unreadable range: verify fails" eval '! _pi_verify_signed deadbeefdeadbeefdeadbeefdeadbeefdeadbeef 2>"$T/v.err"'
check "unreadable range: says so" grep -q "cannot" "$T/v.err"
check "unreadable range: quarantine fails" eval '! _pi_quarantine_unsigned deadbeefdeadbeefdeadbeefdeadbeefdeadbeef 2>/dev/null'
finish
