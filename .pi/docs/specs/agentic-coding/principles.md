# Agentic coding principles

Status: proposed (2026-11-20), drafted by the agent for the human to rewrite. Applies to `/goal`, `/n`, `/drive`, the
gate, the Verifier, replay and every key-result check. These are tie-breakers: when an ADR, a skill and an agent's
judgement disagree, the principle decides. Each "Seen" line says what happened that made the principle necessary.

The system may let an agent grade its own work. It must never let the agent be the only one who looks.

## 1. Record and proof

**P1. Git records claims; replay is the proof.** A commit trailer such as `Check-Head: green` is a claim the agent
typed. It becomes evidence only when something else re-runs the check at the cited commits. A signature proves who
made the claim, not that it is true.
*Seen:* arrival replay of KR-4.2 came back red at head although its commit said green; the claim was honest, the
environment was not recorded.

**P2. Record the environment, not just the code.** A replay pins the commit, gives each run its own temp dir, and
repeats a check that can flake. One run of a timing test is not a verdict.
*Seen:* the base run of KR-4.2 left a `spike-h2-` dir in the shared `/tmp`, which turned the head run red. Two
tests failed `make test-fast` under load and passed on rerun.

**P3. Missing evidence is visible.** Verification works from the record outwards (each `Serves:` commit) and from the
destination inwards (each key result needs a replayable commit). Work nobody recorded must still show up as a gap.
*Seen:* KR-3.1, 3.2, 4.1 and 6.1 were green with no `Serves:` commit, so arrival could not replay them.

## 2. Inspection

**P4. Self-grading is allowed only under independent inspection.** The inspector has its own context, can execute
what it reviews, and where possible is a different model. It forms its verdict before it reads the agent's claims.
*Seen:* a read-only Verifier could only guess at guard bypasses. Probes that ran confirmed one regression
(`>&file` redirects) and two older gaps.

**P5. The senses observe the outcome, not a proxy.** Every outcome has at least one check above the unit tier: a CLI
probe, a real file, a real session. Unit tests show the parts work; they do not show the outcome.
*Seen:* all 10 key results were green, almost all at the unit tier, and the first real `/vi` popup failed on a
`vim` shim no test touched. The specification-gaming appraisal records 300 green tests over an empty shell.

**P6. Grade the senses too.** A check must fail on the base commit, and must fail when the feature is removed. A
check that cannot fail is not a sensor.
*Seen:* `-t '<name>'` checks pass as soon as any test of that name passes; the lock refuses a check that already
passes on base.

## 3. Learning and direction

**P7. Lessons must change behaviour, measurably.** A lesson is typed (rule, check, skill edit) and a later hop cites
the lesson it used. Reject rate and hops per key result should fall over time; if they do not, the loop is not
learning.
*Seen:* `Lesson:` trailers and glovebox notes pile up, and nothing shows a later hop read them.

**P8. Two cadences: the agent changes the road, only the human changes the destination.** The fast loop (observe,
orient, decide, act per hop) may refine its route, its tests and its lessons. The slow loop (plan, do, check, act at a
stop) may propose new key results; the human approves them, and the approval hash enforces it.
*Seen:* at arrival the agent drafted the testing-pyramid key results into a side file; the end-state file stays the
human's.

**P9. The anchors are outside the loop.** Human intent and acceptance testing, and real runtime. A loop that writes,
grades and learns from its own checks can drift as a whole and stay green. Human findings are sensor readings, logged
like gate verdicts.
*Seen:* the human, not the system, found that `/vi` did not open and that `/vi` should edit by default.

**P10. Fail closed when a sensor cannot see.** If a guard cannot parse a command, a check cannot run, or an
environment failure hides the result, the answer is "not proven", never "pass".
*Seen:* the goal-store guard blocks relative and `$VAR` redirect targets it cannot resolve; a base failure caused by
the environment does not lock by default.

## Open

- Which principles become key results (P5 as KR-1.2 and KR-4.4, P2 as KR-3.4, P3 as KR-3.5 are drafted).
- How P7 is measured without making lesson-citing a box to tick.
