#!/bin/bash
# Post-session gates and the remote: commits the remote already has were pulled, not made in
# the session, so they are neither reported nor rewound. Only the remote's own answer counts.
source "$(dirname "$0")/lib.sh"
source "$REPO_ROOT/.config/bash/lib/pi/sandbox.sh"
unsigned() { git -C "$1" -c commit.gpgsign=false commit -q --allow-empty -m "$2"; }
head_of() { git -C "$T/repo" rev-parse HEAD; }
gates() { # <commit-before> : what _pi_run does after a session; sets OUT
  OUT="$(cd "$T/repo" && { _pi_verify_signed "$1" || _pi_quarantine_unsigned "$1"; } 2>&1)"
}
reset_to() { git -C "$T/repo" reset -q --hard "$1"; }

git init -q --bare "$T/remote.git"
git -C "$T/repo" remote add origin "$T/remote.git"
git -C "$T/repo" push -q origin HEAD:refs/heads/main
git clone -q -b main "$T/remote.git" "$T/peer"
git -C "$T/peer" config user.email p@p; git -C "$T/peer" config user.name p
before="$(head_of)"
_PI_REFS_BEFORE="$(git -C "$T/repo" for-each-ref --format='%(objectname)' refs/heads refs/tags)"

# A colleague pushes an unsigned commit; it is pulled during the session.
unsigned "$T/peer" pulled; git -C "$T/peer" push -q origin HEAD:main
git -C "$T/repo" pull -q --ff-only origin main
pulled="$(head_of)"
check "control: the pull moved the branch" test "$pulled" != "$before"
gates "$before"
check "pulled unsigned commit: branch not rewound" test "$(head_of)" = "$pulled"
check "pulled unsigned commit: no warning" lacks "not validly signed"

# The remote moves on after the pull: its tip is not in the local repository.
unsigned "$T/peer" later; git -C "$T/peer" push -q origin HEAD:main
refs="$(git -C "$T/repo" for-each-ref)"
gates "$before"
check "remote moved on: branch not rewound" test "$(head_of)" = "$pulled"
check "asking the remote changes no local ref" test "$(git -C "$T/repo" for-each-ref)" = "$refs"

# An unsigned commit made on top of the pulled one: only that one goes.
unsigned "$T/repo" mine
gates "$before"
check "own unsigned commit on top: rewound to the pulled commit" test "$(head_of)" = "$pulled"
check "own unsigned commit: reported" has "not validly signed"

# The agent can write refs/remotes: a forged one does not make a commit published.
unsigned "$T/repo" forged
git -C "$T/repo" update-ref refs/remotes/origin/forged HEAD
gates "$before"
check "forged remote-tracking ref: still quarantined" test "$(head_of)" = "$pulled"
git -C "$T/repo" update-ref -d refs/remotes/origin/forged

# The remote cannot be asked: fail closed, and say so.
mv "$T/remote.git" "$T/remote.away"
gates "$before"
check "remote unreachable: quarantined" test "$(head_of)" = "$before"
check "remote unreachable: says so" has "could not ask remote origin"
mv "$T/remote.away" "$T/remote.git"
reset_to "$pulled"

# Through the real pi(): a pull from another terminal while the session runs.
reset_to "$before"
unset _PI_REFS_BEFORE
sandboxed "$T/repo" "touch '$T/repo/ready'; for i in \$(seq 100); do [ -e '$T/repo/go' ] && break; sleep 0.1; done; echo DONE" &
job=$!
for _ in $(seq 100); do [[ -e "$T/repo/ready" ]] && break; sleep 0.1; done
git -C "$T/repo" merge -q --ff-only "$pulled"; touch "$T/repo/go"
wait "$job"
check "control: the session was running" test -e "$T/repo/ready"
check "pi(): commit pulled during the session stays" test "$(head_of)" = "$pulled"
finish
