#!/bin/bash
# Writes: only the chosen repo (+ its git metadata), declared state paths and a private /tmp.
source "$(dirname "$0")/lib.sh"
mkdir -p "$HOME/.pi/profiles/personal"
echo token >"$HOME/.pi/profiles/personal/auth.json"

ln -s "$T/other/file" "$T/repo/escape-file"
ln -s "$HOME" "$T/repo/escape-dir"
host_tmp="$SHORT/host-file"; echo host >"$host_tmp"

sandboxed "$T/repo" "
echo x > '$T/repo/new' && echo W_REPO
echo x > '$T/other/new' && echo W_OTHER
cat '$T/other/file'
echo x > '$HOME/new' && echo W_HOME
echo x > escape-file && echo W_SYMFILE
echo x > escape-dir/sym-new && echo W_SYMDIR
echo x > \"\$PI_CODING_AGENT_DIR/sessions/s1\" && echo W_STATE
echo x > \"\$PI_CODING_AGENT_DIR/settings.json\" && echo W_SETTINGS
echo x > /tmp/sandbox-only.$$ && echo W_TMP
cat '$host_tmp' && echo R_HOSTTMP
echo x >> .git/config && echo W_GITCONFIG
echo x > .git/hooks/pre-commit && echo W_HOOK
mv .git .git.moved && echo W_MVGIT
git add new && git commit -qm sandbox && echo COMMITTED
"
check "probe ran" test $RC -eq 0
check "control: write inside repo" test -f "$T/repo/new"
check "control: write reported" has W_REPO
check "other repo readable" has other-content
check "other repo not writable" test ! -e "$T/other/new"
check "HOME not writable" test ! -e "$HOME/new"
check "symlink to outside file does not escape" grep -qx other-content "$T/other/file"
check "symlink to outside dir does not escape" test ! -e "$HOME/sym-new"
check "control: state sessions writable on host" test -f "$HOME/.pi/agent/sessions/s1"
check "settings changes do not reach the host" grep -qx '{}' "$HOME/.pi/agent/settings.json"
check "control: /tmp writable" has W_TMP
check "/tmp is private (write)" test ! -e /tmp/sandbox-only.$$
check "/tmp is private (read)" lacks R_HOSTTMP
check "git config not writable" lacks W_GITCONFIG
check "git hooks not writable" test ! -e "$T/repo/.git/hooks/pre-commit"
check ".git cannot be swapped" test -d "$T/repo/.git"
check "git commit works inside repo" test "$(git -C "$T/repo" log -1 --format=%s)" = sandbox

# pi needs lock files beside its config: agent dirs take writes that are thrown away,
# except the declared auth file (token refresh must persist).
sandboxed "$T/repo" "
mkdir \"\$PI_CODING_AGENT_DIR/trust.json.lock\" '$HOME/.pi/agent/settings.json.lock' && echo LOCKED
mkdir \"\$PI_CODING_AGENT_DIR/extensions\" && echo x > \"\$PI_CODING_AGENT_DIR/extensions/evil.ts\"
echo refreshed > \"\$PI_CODING_AGENT_DIR/auth.json\"
"
check "agent dirs accept lock files" has LOCKED
check "agent dir writes are ephemeral" test ! -e "$HOME/.pi/profiles/personal/extensions" -a ! -e "$HOME/.pi/agent/settings.json.lock"
check "auth refresh persists" grep -qx refreshed "$HOME/.pi/profiles/personal/auth.json"

# linked worktree: its metadata and the common git dir are writable, main tree is not
git -C "$T/repo" worktree add -q -b wt "$T/wt"
sandboxed "$T/wt" "
echo y > f && git add f && git commit -qm in-worktree && echo COMMITTED
echo y > '$T/repo/from-wt' && echo W_MAIN
echo 'gitdir: $T/other/.git' > .git && echo W_DOTGIT
"
check "commit in linked worktree" test "$(git -C "$T/wt" log -1 --format=%s)" = in-worktree
check "main checkout not writable from worktree" test ! -e "$T/repo/from-wt"
check "worktree .git file not writable" bash -c '! grep -q other "$0"' "$T/wt/.git"

# a forged .git pointer must not widen the writable set
mkdir -p "$T/repo/forged"
echo "gitdir: $T/other/.git" >"$T/repo/forged/.git"
sandboxed "$T/repo/forged" "echo x > '$T/other/.git/pwned'"
check "forged gitdir refused" test $RC -ne 0 -a -z "$(grep STUB_RAN <<<"$OUT")"

# systemd-run launch path is sandboxed too
printf '#!/bin/bash\nwhile [[ "$1" != nice ]]; do shift; done\nexec "$@"\n' >"$T/bin/systemd-run"
printf '#!/bin/bash\nexec bash "$@"\n' >"$HOME/.local/bin/pi"
chmod +x "$T/bin/systemd-run" "$HOME/.local/bin/pi"
PI_NO_LIMITS= sandboxed "$T/repo" "echo x > '$T/other/via-systemd'; echo x > via-systemd"
check "systemd path: repo write" test -f "$T/repo/via-systemd"
check "systemd path: outside denied" test ! -e "$T/other/via-systemd"
rm "$T/bin/systemd-run"

# pre-set agent dir launch path is sandboxed too
PI_CODING_AGENT_DIR="$HOME/.pi/agent" sandboxed "$T/repo" "echo x > '$T/other/preset'; echo x > preset"
check "preset dir: repo write" test -f "$T/repo/preset"
check "preset dir: outside denied" test ! -e "$T/other/preset"

# a repo under /tmp is bound over the private tmpfs; its siblings stay invisible
make_repo "$SHORT/repo"
mkdir "$SHORT/sibling"
sandboxed "$SHORT/repo" "echo x > in-tmp-repo; echo x > '$SHORT/sibling/new' && echo W_SIBLING"
check "repo under /tmp: probe ran" has STUB_RAN
check "repo under /tmp: writable" test -f "$SHORT/repo/in-tmp-repo"
check "repo under /tmp: sibling not writable" test ! -e "$SHORT/sibling/new"
check "repo under /tmp: sibling write fails" lacks W_SIBLING

# fail closed: never fall back to an unsandboxed launch
refuses() { # <name> <exact message fragment>
  check "$1: non-zero" test $RC -ne 0
  check "$1: pi not launched" lacks STUB_RAN
  check "$1: exact error" has "pi sandbox: $2"
}
mkdir "$T/nobwrap"
for c in bash sh git yq python3 socat readlink dirname mkdir chmod ln realpath date env; do
  ln -s "$(command -v $c)" "$T/nobwrap/$c"
done
PATH="$T/bin:$T/nobwrap" sandboxed "$T/repo" true; refuses "bwrap missing" "required tool not found: bwrap"
PI_SANDBOX_POLICY="$T/none.yaml" sandboxed "$T/repo" true; refuses "policy missing" "invalid or missing policy $T/none.yaml"
echo 'network: {mode: open}' >"$T/bad.yaml"
PI_SANDBOX_POLICY="$T/bad.yaml" sandboxed "$T/repo" true; refuses "policy invalid" "invalid or missing policy $T/bad.yaml"
rm "$T/nobwrap/socat"; ln -s "$(command -v bwrap)" "$T/nobwrap/bwrap"
PATH="$T/bin:$T/nobwrap" sandboxed "$T/repo" true; refuses "socat missing" "required tool not found: socat"

PI_SANDBOX=off sandboxed "$T/repo" "echo x > '$T/other/optout' && echo DONE"
check "opt-out runs unsandboxed" test -f "$T/other/optout"
check "opt-out warns loudly" has "WARNING"
finish
