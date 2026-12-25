---
brief_id: BR-001
goal_id: g-an-agent-started-through-pi-can-write-only-to
branch: feat/pi-sandbox
status: closed
end_state: docs/explanation/end-state-evolution.md
closed_at: 2026-12-24T11:37:52Z
closed_by: check
---

# BR-001: An agent started through pi() can write only to the one chosen repository and explicitly listed state paths, cannot read the user's secrets, and can reach only the network destinations that a declared policy allows.

**Status:** landed · **Serves:** none · **Supersedes:** none

## Anti-goals
- Do not adopt OpenShell by default: research how it handles writes, secrets and network policy first, then record the choice in the ADR.
- Do not make other repositories unreadable: they stay mounted read-only.
- Do not fall back silently to an unsandboxed pi when a sandbox layer is missing or fails.
- Do not print, copy or commit real secrets in tests, logs or docs: use canary values.
- Do not break the live pi() function or running sessions: work only in this worktree.

## Done-check
- test -s docs/architecture/ADR-018-pi-sandbox.md
- bash tests/pi-sandbox/test-writes.sh
- bash tests/pi-sandbox/test-secrets.sh
- bash tests/pi-sandbox/test-network.sh

## Receipts
- goal ref refs/goals/feat-pi-sandbox: e6133b54cd885a6803e3faf88e99b2914c9688b4
- done-check passed at HEAD 7effcbf158853330c054f171ad4fcbec3d8afbba
