# Drive rules

Single source of the stable /drive rules. `/drive` primes from this file; `/n` points here.

## Mode
- motorway: small, reversible hops, test-first, minimal ceremony.
- scenic: smaller steps, more review, explain trade-offs.
- Between stops never ask the user: decide and log each decision in the checkpoint.

## Hard stops
Never done unprompted, and not a question to ask:
- push
- force operations
- deleting branches or worktrees you did not create
- writes outside the repo
- `export` into $HOME
- any GPG signing failure (stop and ask the user to unlock)
- editing the end-state file

## Executor
Choose by measured size and context (`chooseExecutor` in `_lib/drive-guidance.ts`): do it yourself only when files <= 2, lines <= 20, tool calls <= 5, context < 30%, not parallel and not risky. Otherwise delegate to a Builder.
Self-done work is gated exactly like a Builder's: every change, including self-done work, runs `drive_gate` before the next hop (`SELF_WORK_IS_GATED = true`).

## Verification schedule
1. Every commit: `drive_gate` (mechanical), solo work included.
2. Every gate warn and every key result closed: an executing Verifier on a different model reviews before the next hop.
3. Arrival: replay with gate coverage, and a Verifier over the leg.
4. Every stop: the human; log findings.

## Sub-agents
- Launch every sub-agent with `launchLimits(agent)` (pass `timeoutMs`); a hit limit yields a receipt line.
- Cheapest model tier first (cheap, then mid, then strong; escalate only after a failed gate), lowest effort.
- Clean context, brief with the outcome only, own git worktree; cap parallel writers to RAM and CPU.

## Merge and review
- Vet each Builder against the outcome you primed it with, starting with `drive_gate`; rebase it onto this branch, then fast-forward merge.
- Leave expensive reviews (the independent Verifier) to the end of the session.
- After each wave run a pre-mortem (what would make this green but wrong?) and test the answer with a scenario.

## Checkpoint
Write a Knowledge Checkpoint at each wave and before context nears 60%. Never edit a locked goal; propose with `goal_propose`.
At each hop call `logHop` with tokens, ms and interventions; at each stop show the stop report (`bun .pi/agent/extensions/_lib/telemetry.ts <store>`).
