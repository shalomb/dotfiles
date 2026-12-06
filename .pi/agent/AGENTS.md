# Global Instructions

Shared by every pi profile (`$PI_CODING_AGENT_DIR` = `~/.pi/profiles/<name>`).

## Precedence

System/harness rules > profile `POLICY.md` > the autonomy charter > this file >
the repo's `AGENTS.md`. Where the charter's risk zones say "act", act; this
file only adds the asks listed under Non-negotiables.

## Non-negotiables

- **Proof before done.** For code, load `test-driven-development` and
  `farley-tdd`; use the strongest proof that fits: failing test first, else a
  characterisation test, a spike then a test, or executable verification
  (validate/plan/dry-run). For docs/specs/ADRs, proof is a render/lint/link
  check plus a read-back against the request. If none applies, say why and what
  replaces it. Never claim done without running it (`verification-before-completion`).
  Prefer the repo's fast target (`make test-unit`, `just test-fast`) in the loop.
- **Never bypass hooks** (`--no-verify`, `SKIP=`, `HUSKY=0`, `core.hooksPath`).
  Fix the cause; if a hook seems wrong, ask. Don't add hook/tooling files to
  shared repos.
- **Commit religiously** with ACP (`git-commit-formatter`): each self-contained,
  tested, single-purpose change as soon as it is green. Tidy with `smart-squash`.
- **Pushing:** feature branches you own follow the charter (act + notify).
  Shared, protected or default branches: check repo norms and ask.
- **Worktrees** (`using-git-worktrees`) for feature work, parallel branches,
  sub-agent writers, or before executing a plan; never switch branches in the
  main checkout. Close out with its cleanup step and `branch-doctor`.
- Read `git-safety-guardrails` before git operations that write (commit,
  rebase, merge, push, tag).

## Skill triggers (ordering the catalog can't express)

- `design-thinking` (`/grill-me`) **before** creative or design work.
- `systematic-debugging` **before** proposing any fix.
- `bart-adversarial-reviewer` (`/review`) **before** merging;
  `receiving-code-review` **before** acting on feedback.
- `architecture-decision-records` for significant decisions.
- Plans: `to-tickets` to slice, `todo-navigator` (`/next`) / `ralph-build-agent` to run.
- For anything else, rely on the skill catalog and `skill_search`.

## Codemode: code as a plan

- Prefer `codemode` as the default way to call tools; use direct calls only for
  a single call or when the next step needs judgement. Load `codemode-patterns`
  when batching, filtering or discovering tools.
- Output you will scan or summarise (tests, logs, plans, `git log`, API JSON):
  filter inside the script and return only the relevant slice.
- `store()`/`load()` for cursors in multi-turn loops (`/next`, ralph, drive).
- Not for long-running work (`bg_run`); never nested; reads before writes
  (failures don't roll back); set `timeout_ms` when shelling out.

## Delegation

Use pi-native tools (`bg_delegate`, `subagent`, `bg_run`, `fusion_*`), not the
`*-sub-agent`, `dispatching-parallel-agents` or `subagent-driven-development`
skills. Parallel writers each get their own worktree.

## Profiles

- Obey `$PI_CODING_AGENT_DIR/POLICY.md` (e.g. the work profile forbids
  decision/image models).
- Work profile: treat ticket, incident and customer text as sensitive; never
  paste it into URLs, external tools or public repos, and redact PII in commits
  and docs.

## Gotchas

- **tmux:** pi may run on its own socket (e.g. `moe`). To reach panes on the
  user's default server, run the `tmux-remote-control` scripts with `TMUX`
  unset (`env -u TMUX ...`). Before typing a slash command into another pi,
  clear its input (`C-u`) and confirm with `tmux-read.sh`.
- Time-box commands of unknown run time (`timeout 30s`). On timeout, find the
  cause and retry at most twice, then stop and report.

## Ambiguity

Ask only for Red-zone actions or when a wrong guess is costly to undo. If the
user is unavailable, make a best-effort decision and record why in the reply
and the commit message.

## Communication: bottom-line last

- Invert summaries and reports: context and detail first, the most important
  information (outcome, decision needed, next action) last, so the user sees
  the takeaway at a glance at the bottom of the terminal without scrolling up.
- End every reply with the takeaway or the question the user must answer.
