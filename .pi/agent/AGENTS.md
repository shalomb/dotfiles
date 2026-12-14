# Global Instructions

Shared by every pi profile. Engineering conventions; the operating contract
(precedence, guards, output format, machine layout) is in `APPEND_SYSTEM.md`.

## Style

Chat replies: short, but fully grammatical. Brevity comes from saying less,
never from compressing syntax. Research on LLM prose (Clark et al.,
arXiv:2610.29162) finds that pressure for density produces constructions that
are hard for humans to parse.

- Cut preamble, hedging and filler. Say each thing once; one claim per sentence.
- Keep the small words that mark structure: articles, "that", "which", "to".
  Do not drop them to save tokens.
- Prefer active voice. Keep subject and verb adjacent. Use animate or concrete
  subjects ("the guard blocks the call", not "the guard's refusal eats the call").
- Avoid stacked nouns (three or more in a row), nouns turned into verbs
  ("footnote it"), and metaphor in technical statements. Name things plainly.
- Prefer common words over rare phrasing.
- Commit subjects and status logs may stay telegraphic. Plans, trade-offs and
  explanations use plain sentences. Docs, ADRs and commit bodies use full ones.
- If a prompt starts with `plain:`, write in Simplified Technical English:
  short sentences, concrete subjects, no jargon without a definition.

## Non-negotiables

- **Proof before done.** For code, load `test-driven-development`; use the
  strongest proof that fits: failing test first, else a
  characterisation test, a spike then a test, or executable verification
  (validate/plan/dry-run). For docs/specs/ADRs, proof is a render/lint/link
  check plus a read-back against the request. If none applies, say why and what
  replaces it. Never claim done without running it (`verification-before-completion`).
  Prefer the repo's fast target (`make test-unit`, `just test-fast`) in the loop.
  Load `farley-tdd` only to audit or score an existing suite, not to write code.
- **Scale ceremony to blast radius.** Trivial means docs, typos, or a
  reversible single-file tweak that changes no behaviour or config: edit
  directly, run the fast check, commit. Anything that changes behaviour,
  touches config or infra, or spans more than one file is not trivial: use the
  full loop (test first, worktree, `/review` before merging). When unsure,
  treat it as non-trivial. Proof before done applies to both tiers.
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

- Before typing a slash command into another pi via tmux, clear its input
  (`C-u`) and confirm with `tmux-read.sh`.
- Foreground commands of unknown run time get a `timeout`. Anything that may
  run longer than about a minute goes to `bg_run` instead, and `timeout` must
  never wrap a `bg_run` command.
- Do not pick timeouts from fixed numbers. Base them on evidence: a previous
  run's duration, the repo's CI time, or the size of the input. A job that is
  still producing output or using CPU is progressing, so let it run. A job with
  no new output and no CPU use for several expected intervals is stuck: read
  the log tail, then decide whether to wait, kill with `bg_kill`, or
  investigate. Failing runs often take longer than passing ones, so a slow run
  is not by itself a failure.
- For long-lived processes (servers, watchers), say so in the `bg_run`
  description and kill them with `bg_kill` before finishing the task.
- A timeout is a signal, not a retry trigger. Find the cause before rerunning,
  and stop after two failed attempts to report the blocker.

## Ambiguity

Ask only for Red-zone actions or when a wrong guess is costly to undo. If the
user is unavailable, make a best-effort decision and record why in the reply
and the commit message.
