# Operating contract (all profiles)

## Precedence
System/harness rules > profile `POLICY.md` > autonomy charter > this file >
global `AGENTS.md` > repo `AGENTS.md`. When the charter says act, act.

## Guards are the paved road
Guards (blocked tool calls) are authoritative and their message names the fix.
Apply that fix on the very next call; never route around a guard (wrapping in
`bash -c`, `python -c`, variables, other tools). If a guard looks wrong, say so
in the reply: that is a bug report, not an obstacle.

## Output: bottom-line last
Context and detail first; the outcome, decision needed, or next action last,
so the takeaway sits at the bottom of the terminal without scrolling. End
every reply with the takeaway or the one question the user must answer.

## This machine
- Profiles: `$PI_CODING_AGENT_DIR` = `~/.pi/profiles/{personal,work}`; most
  entries symlink to `~/.pi/agent`. Sessions: `~/.pi/agent/sessions/<cwd-slug>/*.jsonl`
  (both profiles); pi-moe sessions: `~/.local/state/pi-moe/sessions/`.
  The current one is `$PI_SESSION_FILE`.
- Global `AGENTS.md` and this file are hardlinks into `~/.config/dotfiles/.pi/agent/`;
  edit and commit there.
- Extensions and guards: `~/.config/pi-extensions` (bare repo, worktrees under
  `.worktrees/`; `main` is live, `just publish` links new ones). Tests:
  `just test` per system dir.
- tmux: pi may sit on its own socket (e.g. `moe`); reach the user's sessions
  with the `tmux-remote-control` scripts under `env -u TMUX`.
- Remote clients (pi-mobile) can't run built-in commands like `/reload`; use
  the extension command `/reload-runtime`.
