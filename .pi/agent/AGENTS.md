# Global Instructions

- Always apply the `modern-cli-overrides` skill: use modern CLI tool replacements
  (rg, fd, sg/ast-grep, jq/yq, httpie) instead of grep/find/curl/sed/awk whenever
  available, before running any shell command that would otherwise use the
  traditional tool.
- Always apply the `git-commit-formatter` skill (ACP: Atomic Commit Protocol,
  Conventional Commits) when forming any git commit.
- For any coding or development work, load and apply the `test-driven-development`
  and `farley-tdd` skills. Always establish proof that what you build is correct,
  using the strongest option that fits: a failing test first; otherwise a
  characterisation test, a spike followed by a test, or executable verification
  (validate/plan/dry-run). If none applies, say why and what check replaces it.
  Never claim work is done without running that proof
  (see `verification-before-completion`). During the loop prefer the repo's fast
  test target (e.g. `make test-unit`, `just test-fast`); do not run the full
  suite on every edit.
- Never bypass commit hooks (`--no-verify`, `SKIP=`, `HUSKY=0`, `core.hooksPath`
  overrides). If a hook fails, fix the cause; if a hook seems wrong, ask the user.
  Do not add hook or tooling files to shared repos to set up quality gates.

## Git: commit religiously, isolate with worktrees

- Apply ACP (`git-commit-formatter`) religiously. Git makes commits cheap and
  reversible, so commit every self-contained, tested, single-purpose change as
  soon as it is green. Never sit on uncommitted work or batch unrelated changes.
  Tidy noisy history later with `smart-squash`.
- Committing is always fine. **Pushing** depends on repo context (shared branch,
  protected main, CI cost, ownership): check the repo's norms and ask if unsure.
- Read `git-safety-guardrails` before any git operation (GPG signing on, no
  interactive editors, prompts suppressed).
- Use `using-git-worktrees` for feature work needing isolation, parallel
  branches, sub-agent writers, or before executing a plan. Work in a worktree,
  not by switching branches in the main checkout. Close out with the
  cleanup step of `using-git-worktrees` and `branch-doctor`.

## Skills to apply by situation

- **Design/planning**: `design-thinking` (`/grill-me`) before creative work;
  `to-tickets` to slice a plan; `todo-navigator` (`/next`) and
  `ralph-build-agent` to run it; `architecture-decision-records` for
  significant decisions.
- **Debugging**: `systematic-debugging` before proposing any fix.
- **Review**: `bart-adversarial-reviewer` (`/review`) before merging;
  `receiving-code-review` before acting on feedback; `test-design-review` for
  reviewing tests.
- **Code exploration**: `codemap`, `ast-grep` (`sg`), `git-forensics`,
  `git-repo-discovery`.
- **Tooling**: `uv` instead of pip/venv; `justfile-assistant` for task runners;
  `github-cli` for GitHub; `aws-cli`, `terraform-dev`, `tfc-api` for infra.
- **Tasks/memory**: `todo-navigator` for backlog; `lessons-learned` and
  `software-design-principles` to capture takeaways.
- **Research/web**: `web-to-markdown` to ingest URLs/documents;
  `native-web-search` for quick research.
- **Interactive/long-running CLIs** (REPLs, debuggers, prompts needing
  keystrokes): `tmux-remote-control`. For non-interactive long-running
  commands use pi's `bg_run`, not tmux.

## Codemode: code as a plan

- Prefer `codemode` as the default way to call tools; fall back to direct
  calls only for a single call or a step that needs judgement between calls.
- Load the `codemode-patterns` skill when batching, filtering or discovering tools.
- Two or more independent tool calls → one `codemode` script (`Promise.allSettled`),
  never serial single calls.
- Any output you will scan, grep or summarise (tests, logs, plans, `git log`, API
  JSON) → run it via `tools.bash` inside a script and return only the relevant
  slice. Never let raw bulk output into context.
- Mechanical dependent chains (read → regex/JSON/exit-code decision → act) → one
  script. Chains that need judgement stay as direct calls.
- Discover unlisted/MCP tools with `searchTools()`/`describeTool()` inside the same
  script; use `tool_search` only when the tool must stay declared for later turns.
- Use `store()`/`load()` for cursors and per-item summaries in multi-turn loops
  (`/next`, ralph, drive).
- Not for long-running work (`bg_run`), never nested, reads before writes
  (failures do not roll back), set `timeout_ms` on scripts that shell out. The
  CLI guards (modern-cli, uv) apply inside scripts too.
- Whether decision/image models (`models.classify`, `models.generateImages`) may be
  used is profile-specific: obey the `<profile_policy>` section of the system
  prompt (from `$PI_CODING_AGENT_DIR/POLICY.md`).

## Delegation and background work: use pi-native tools

- Use pi's built-in extensions, not the `*-sub-agent`, `dispatching-parallel-agents`
  or `subagent-driven-development` skills:
  - `bg_delegate` for read-only background investigation seeded with the
    current conversation (retrieve with `bg_result`).
  - `subagents_enable` then `subagent` for specialist, review or parallel work,
    only when the request or instructions authorise delegation.
  - `bg_run` for long-running commands (tests, builds, servers); don't poll,
    wait for the completion notification.
  - `fusion_*` for multi-model reasoning, research and validation.
- Parallel writers still need isolation: give each its own worktree
  (`using-git-worktrees`).

## Communication: bottom-line last

- Invert summaries and reports: context and detail first, the most important
  information (outcome, decision needed, next action) last, so the user sees
  the takeaway at a glance at the bottom of the terminal without scrolling up.
- End every reply with the takeaway or the question the user must answer.

## Ambiguity and time limits

- Ask when instructions are ambiguous. If the user is unavailable, make a
  best-effort decision and record why.
- Time-box every command whose run time is unknown (e.g. `timeout 30s`). Give it
  room to finish, but never let it hang.
- On a timeout, find the cause and retry a few times at most, then stop and report.
- Run long jobs in the background (`bg_run`) and wait for the completion notice.
