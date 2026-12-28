# ADR-018: Run pi inside a bubblewrap sandbox

- **Status:** Withdrawn from this repository on 2026-12-28
- **Date:** 2026-12-24
- **Decider(s):** repo owner

## What was decided

`pi()` ran every launch inside a bubblewrap sandbox with a filtering network proxy and
mandatory commit signing.

## Why it was withdrawn

The sandbox broke everyday work: for example, `make check` in a Go project failed inside it
for several independent reasons. It also contained little, because the shipped policy gave
the agent the host's tmux server and ssh-agent.

The code, its tests, its history and the full text of this ADR moved to a separate
repository, `pi-sandbox`, where the concept is being redesigned. `pi()` starts pi directly
again. Nothing in this repository checks for or depends on the sandbox.

## What stays here

The gate for signed pushes stays, because it protects every repository, with or without a
sandbox:

- `.config/git/global-hooks/` holds a dispatcher for every hook name. It runs the
  repository's own hook first. Its `pre-push` then refuses commits that the remote does not
  have and that carry no valid signature.
- The hook asks the remote which commits it has (`git ls-remote`). It does not trust
  `refs/remotes/*`, which anything that runs in the repository can forge. If the remote
  cannot be asked, the push is refused.
- `core.hooksPath` in `.config/git/config` turns it on. A repository that sets its own
  `core.hooksPath` overrides it; this repository does, and calls the same gate from
  `.config/git/hooks/pre-push`.

Two gates went away with the sandbox: the check of new commits when a pi session ends, with
its quarantine of unsigned ones, and the question to GitHub at launch whether a branch
requires signatures.

## Evidence

- test: `tests/git/test-push-gate.sh`
- test: `tests/pi/launch.bats` ("launch is direct")
