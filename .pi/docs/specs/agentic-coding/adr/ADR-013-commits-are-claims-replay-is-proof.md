# ADR-013: Commits are claims, replay is proof

- **Status:** Proposed (2026-11-20), drafted by the agent; the human accepts or rewrites it.
- **Puts into practice:** [principles](../principles.md) P1, P2, P3, P6, P10.
- **Amends:** ADR-004 (the Verifier executes), ADR-009 (a check is graded, not only run). Relates to ADR-006 (lessons),
  ADR-012 (arrival).

## Context

Every hop commit carries trailers (`Serves`, `Road`, `Check`, `Check-Base`, `Check-Head`, `Gate`, `Lesson`) and arrival
replays them (KR-3.3). On 2026-11-20 the first full replay showed three gaps:

- KR-4.2 replayed red at head although its commit said green: its base run left a `spike-h2-` dir in the shared
  `/tmp`, which the head run then saw. The commit pinned the code, not the environment.
- KR-3.1, 3.2, 4.1 and 6.1 were green with no `Serves:` commit, so arrival could not replay them at all.
- A timing test failed `make test-fast` under load and passed on rerun. One run is not a verdict.

The trailers are written by the same agent that did the work. A GPG signature proves who wrote them, not that they
are true.

## Decision

1. **Git is the record of claims.** Trailers stay as they are; nothing reads `Check-Head` as a fact.
2. **Replay is the proof, in a clean environment.** Each check runs at base and at head in its own worktree and its
   own `TMPDIR`. A check that disagrees with itself across 3 runs is reported `flaky`, never `pass`.
3. **Coverage both ways.** Arrival fails if any key result has no replayable `Serves:` commit (outside in), as well as
   when a `Serves:` commit fails replay (inside out).
4. **Evidence survives history edits.** A commit with a `Serves:` trailer is never squashed into another. If a branch
   must be rewritten, replay runs before and after, and the trailers move to the new commit with `Check-Base` re-run.
5. **Later verdicts go in notes, not rewrites.** UAT findings, "this check proved weak" and Verifier verdicts attach
   to the commit under `refs/notes/verify`. Replay reads them; a `weak` note voids that commit's evidence.
6. **A check is graded, not only run.** Replay also records the check's tier (unit, integration, end-to-end, file
   probe) and, where cheap, whether removing the feature turns it red.

## Consequences

- Good: the record stays one place (git) while trust moves to something the agent cannot type.
- Good: KR-4.2-style leaks and four unreplayable key results become red checks, not surprises.
- Bad: replay gets slower (3 runs for suspected flakes, a worktree per run).
- Bad: the no-squash rule for `Serves:` commits conflicts with "squash WIP commits" in the repo's commit strategy;
  WIP commits without a `Serves:` trailer can still be squashed.
- Open: whether `refs/notes/verify` is pushed with the branch (notes are not pushed by default).

## Evidence wanted before acceptance

- KR-3.4 (replay in its own `TMPDIR`) and KR-3.5 (every key result served) green.
- One arrival replay with zero manual cleanup.

## Considered options

- **Trust signed trailers.** Rejected: signing proves authorship, not truth (P1).
- **Separate evidence database.** Rejected: it drifts from the code; git travels with it.
- **Replay inside out only.** Rejected: unrecorded work stays invisible (P3).
