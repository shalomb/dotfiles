# ADR-018: Run pi inside a bubblewrap sandbox

- **Status:** Accepted
- **Date:** 2026-12-24
- **Decider(s):** repo owner
- **Consulted:** none
- **Informed:** users of `pi()`

## Context

pi is a coding agent that runs shell commands with the user's full rights. It should write only to the chosen repo and declared state paths, not read the user's secrets, and reach only declared network destinations.

## Decision Drivers

1. **DRV-01 Write containment:** one repo plus listed state paths.
2. **DRV-02 Secret isolation:** files, env vars, sockets, host processes.
3. **DRV-03 Egress control:** declared destinations only, including no direct IP, DNS or IPv6.
4. **DRV-04 Fail closed:** never run unsandboxed silently.
5. **DRV-05 Same workflow:** pi keeps working on the real repo in place.

## Domain Quality Framework Alignment

- **Domain Archetype:** Software & Code
- **Primary Framework:** ISO/IEC 25010 & Evolutionary Architecture
- **Guiding Quality Pillars:**
  1. *Security:* confidentiality and integrity of the host.
  2. *Usability:* no new step to start pi.

## Decision

`_pi_run` prefixes every launch (systemd scope or direct) with `lib/pi/pi-sandbox-exec`, driven by `.config/pi-sandbox/policy.yaml` (user copy `~/.config/pi-sandbox/policy.yaml`, override `PI_SANDBOX_POLICY`).

- **Filesystem:** `--ro-bind / /`; private `/tmp`, `/run`, `/var/tmp`; writable binds for the git toplevel, its common git dir and the policy `write` paths; secrets in `hide` are covered by empty read-only mounts. Other repos stay readable.
- **Stub files:** `stub_files` paths are replaced by a read-only file, generated on the host at launch, holding only the declared string fields. `~/.claude.json` gets `userID` and `oauthAccount.accountUuid`, which pi's Anthropic attribution requires. A missing or malformed real file gives one warning and no stub; the file stays unreadable.
- **Git metadata:** `config`, `hooks` (also of submodules), `config.worktree` and linked-worktree pointer files are read-only, so the agent cannot plant commands that the host's git runs. A `.git` pointer that does not point back to its own worktree is refused.
- **Processes and env:** private PID, IPC and UTS namespaces. The env is rebuilt from the policy allowlist; `*TOKEN*`, `*KEY*`, `*SECRET*`, `*PASSWORD*` are always dropped.
- **Network:** the network namespace is always unshared. In `allowlist` mode an HTTP/CONNECT proxy on the host listens on a unix socket; `socat` relays `127.0.0.1:3128` to it inside. The proxy resolves names itself, refuses unlisted hosts and ports, IP literals, and non-public addresses (unless the name is in `allow_private`), and dials the address it checked.
- **Fail closed:** missing tool, launcher or policy, invalid policy or unsupported git layout stops pi. Only `PI_SANDBOX=off` opts out, with a warning.

Outside a git repository pi still starts, with no repo writable.

### Deviations from the initial design

1. **Python launcher** builds the bwrap argv instead of bash, because it also parses YAML and runs the proxy. `sandbox.sh` only selects it.
2. **Agent dirs are throwaway overlays** (`ephemeral`). Real pi fails at startup on a read-only agent dir (`EROFS ... trust.json.lock`). Making the dir writable would let the agent plant extensions for later runs.
3. **The auth file is writable**, not only readable. With a discarded write, a token refresh could rotate the refresh token and lose it.
4. **Git `config`/`hooks` read-only**, added to close a host-execution escape.
5. **`bg_run` uses plain bash:** `bg-scoped-bash` needs the systemd user bus, which is hidden. Background jobs share pi's memory scope.

### Review hardening (adversarial review of this branch)

6. **Proxy log is host-only:** `~/.cache/pi-sandbox/proxy.log`, outside every writable path, opened with `O_NOFOLLOW` (a symlink refuses the launch) and logging only a sanitized method, host and port. It used to live in the writable `~/.cache/pi-diag`, where a planted symlink made the host append agent-chosen text to any file.
7. **More credential stores hidden** (`~/.gemini`, `~/.copilot`, `~/.cursor`, `~/.jfrog`, several `~/.config/*` stores). It is still a denylist; the revisit trigger below covers new finds.
8. **`config.worktree` is pinned** read-only (created empty if missing) when `extensions.worktreeConfig` is on, so the agent cannot plant `gpg.program` or `core.fsmonitor` for the host's git.
9. **The chosen repo may sit inside a hidden host share** (`/media`, `/mnt`); it is bound after the share is hidden. The allowed shares are the policy key `share_roots`; a repo inside any other hidden path (a hidden `$HOME` path, or `$GNUPGHOME` or the tmux socket directory outside `$HOME`) is refused.
10. **Post-session gates:** a snapshot of branch and tag tips at launch lets `_pi_verify_signed` see commits on any branch; an unborn HEAD is checked; a `before` that is no longer an ancestor still quarantines; a failing `git log` is a failure, not a pass. Only the checked-out branch is rewound; unsigned commits elsewhere are reported.
11. **The pre-push gate asks the remote** (`git ls-remote`) which commits it has, instead of trusting `refs/remotes/*`, which the agent can forge. If the remote cannot be asked, the push is refused.
12. **The git wrapper also refuses abbreviations** of `--no-gpg-sign` (git accepts `--no-gpg`). It stays advisory: `git commit-tree` and the real binary bypass it, and the host checks are authoritative.
13. **Remote detection** parses the host of the origin URL: any host containing `github` (ssh aliases too) is asked; an unparseable one is `unknown` (fails closed).

## Y-Statement

| Dimension | Detail |
|---|---|
| **Context** | An agent runs arbitrary commands as the user. |
| **Constraint(s)** | Unprivileged host, work on the repo in place (DRV-05). |
| **Requirement(s)** | DRV-01 to DRV-04. |
| **Decision** | bubblewrap plus a filtering proxy. |
| **Alternatives Rejected** | OpenShell, firejail, Landlock only. |
| **Rationale** | Small, local, no daemon, testable from `pi()`. |
| **Tradeoff Accepted** | Denylist for secrets; the agent can request signatures while pi runs. |
| **Decision Authority** | Repo owner; review 2027-03-24 |

## Architectural Reification & Enforcement

`make test-pi-sandbox` drives the real `pi()` with a stub `pi` running probes inside the sandbox. Every denial has a succeeding control; missing tools fail the run.

`make test-pi-sandbox-live` checks what those tests replace with throwaway stand-ins: from inside the deployed sandbox it logs in to GitHub and one ssh host (`LIVE_SSH_HOST`, default `mac`), signs with gpg and lists the panes of the real tmux server. It needs the network and unlocked keys (run it in a terminal to be asked for a passphrase), so `make test` does not include it.

## Consequences

### Positive Outcomes (+ Gains)
+ A misbehaving agent cannot change other repos or HOME, or send data to unlisted hosts (only with `agents.tmux` and `agents.ssh` off, see Residual Risks).
+ Policy is one declared file.

### Negative Consequences & Trade-offs (- Costs & Accepted Debt)
- **Signing is mandatory and bridged** (`signing.required`, default true). The sandbox gets only gpg-agent's restricted extra socket (sign and decrypt, no key export), a copy of the public keyring, `no-autostart`, and a `git` wrapper first on `PATH` that forces `commit.gpgsign`, `tag.gpgsign` and `gpg.program` and refuses `-c`/`--config-env` on those keys, `gpg.*`, `user.signingkey`, and `--no-gpg-sign`/`--no-sign`. pi does not start when the agent socket or public keyring is missing. Residual risks: (1) a compromised agent can request signatures from your key while pi runs, using whatever the agent has unlocked or cached; (2) the wrapper does not stop a call to the real git binary, so after each session the host runs `_pi_verify_signed` over the new commits and warns on any that are not validly signed (a detection, plus the quarantine below); (3) `signing.required: false` in the policy is a loud opt-out. Tests: `tests/pi-sandbox/test-signing.sh`.
- **Hard gates for unsigned commits** (the wrapper alone can be bypassed), strongest last:
  1. *Quarantine after the session* (on by default): `_pi_quarantine_unsigned` keeps the branch as the session left it on `refs/pi-quarantine/<branch>-<time>` and rewinds the branch to just before the oldest unsigned one. It needs a linear history on a checked-out branch and a working tree that `git reset --keep` accepts; otherwise it warns and leaves the commits. `PI_SIGNING_QUARANTINE=off` disables it. Commits that a configured remote already has were pulled, not made in the session, so both the warning and the quarantine skip them. The host asks the remote itself (`git ls-remote`, plus an objects-only fetch when the remote has moved on), and only when a new commit is not validly signed; `refs/remotes/*` is ignored because the agent can forge it. If the remote cannot be asked, pulled commits are still quarantined and a message says why. Recover with `git merge --ff-only refs/pi-quarantine/...` after signing. Tests: `tests/pi-sandbox/test-quarantine-remote.sh`.
  2. *Global pre-push gate* (opt-in per machine): `.config/git/global-hooks/` holds a dispatcher for every hook name. It runs the repo's own hook first (so pre-commit and others still work), and `pre-push` refuses commits that are on no remote and have no valid signature. It is enabled by `core.hooksPath` in the tracked `.config/git/config`, which ships with the hooks, so deploying `.config/git/` from the main checkout turns it on with no window where the directory is missing (git runs no hooks at all when `core.hooksPath` points at a missing directory). A repo that sets its own `core.hooksPath` (dotfiles does) overrides it. It subsumes a shell `git push` function, which a plain `/usr/bin/git` would skip, so I did not add one.
  3. *Remote-driven strictness* (`_pi_signing_strict`, on each launch): the host asks GitHub through the user's `gh` login whether the current and default branches require signatures (rulesets with `required_signatures`, or classic branch protection). Where they do, `PI_SANDBOX=off`, `signing.required: false` and `PI_SIGNING_QUARANTINE=off` are all refused or ignored. If the remote cannot be asked (no `gh`/`jq`, offline, a non-404 error such as 403 on a private repo without protection access), pi does not start; `PI_SIGNING_ASSUME=off` launches with the default policy instead. A repo with no GitHub `origin` is not asked. Cost: about four `gh api` calls per launch, none cached. Tests: `tests/pi-sandbox/test-remote-strict.sh`.
  4. *Remote branch protection*: enable "Require signed commits" on the default branch. This is the only gate that no local process can bypass. It is a repository setting and is not applied by this change.
- **`git fetch` and `git push` work for GitHub over HTTPS only**, with the `gh` login as credential helper. Remotes with an SSH URL use the ssh bridge below.
- **Host agents** (policy `agents`, on in the shipped policy at the owner's request; absent means off). Tests: `tests/pi-sandbox/test-agents.sh`.
  - *ssh*: the sandbox gets the ssh-agent socket, `~/.ssh/known_hosts`, `*.pub` and a copy of `~/.ssh/config` with connection sharing turned off. Private key files stay hidden. Connections go through the proxy; `"*:22"` in `network.hosts` allows port 22 on any host, IP addresses and private networks included. Other ports need their own entry. An unknown host key is still refused unless the command accepts it, and is then remembered for that session only. Locked keys are unlocked at launch, like the signing key.
  - *tmux*: the sandbox gets the user's real tmux socket directory, `TMUX*` variables and the two `/tmp` directories through which the tmux skill exchanges files with a pane. A `pgrep` wrapper answers `pgrep -P <pane pid>` through the tmux server, because the skill would otherwise take every busy pane for idle and send it Ctrl-C. Delivery to another pi over its a2a endpoint does not work inside; `tmux-dispatch` falls back to pasting.
- **Skills and their slash commands are readable** through the policy key `read`, although they live on a hidden share. The commands are per-file links from `extensions/` and `prompts/` into `commands/pi` beside the real `skills/`; without that entry they dangle and the commands vanish silently.
- **The signing key is unlocked at launch.** gpg-agent caches passphrases for the restricted socket apart from the host's, and a request from inside names no terminal, so the prompt used to open mid-session in an unrelated shell. On a terminal, the launcher now signs once through that socket before pi starts. A cancelled prompt only warns. When the cache expires (24 hours here), a running session can still prompt elsewhere. Tests: `tests/pi-sandbox/test-unlock.sh`.
- **`gh` works with the user's own login:** `~/.config/gh` is readable but not writable (its `gh-*` siblings stay hidden). This needs the token in `hosts.yml`; a token in the system keyring stays unreachable.
- State that pi or extensions write in the agent dirs, other than `sessions`, `cache`, `tmp` and auth, is lost on exit. Add paths to `write` to keep them.
- Tools that ignore `HTTP(S)_PROXY` have no network. New providers or registries must be added to `network.hosts`.
- Needs `bubblewrap`, `socat`, `python3-yaml`, `git`.
- Submodule working directories are refused as the chosen repo.

### Residual Risks
- **Auth file:** the active profile's credential is readable and writable by the agent, and it can send it to any allowed host.
- **GitHub login:** the agent can read the token in `~/.config/gh/hosts.yml` and act with all of its scopes through `api.github.com`: read private repositories, write to any repository the token can, and send the token to an allowed host. Accepted by the repo owner so that `gh` works; a separate fine-grained token was the narrower alternative.
- **Account identifiers:** the agent can read the two `~/.claude.json` identifiers in the stub (not credentials) and send them to an allowed host.
- **Session registry:** `$XDG_STATE_HOME/pi-registry` is writable and persists, because the session-registry extension otherwise fails with `attempt to write a readonly database`. It is shared by all sessions, so a misbehaving agent can read, falsify or delete records of other sessions, including file paths and digests that later sessions read.
- **agent-skills state:** `~/.cache/agent-skills` is writable and persists, because `/goal` and the todo backlog create `todos/<repo>/locks` there and fail with `ENOENT ... mkdir` on a read-only cache. It also holds scratch notes, handoffs and the `/doc` library, which an nginx viewer serves, so a misbehaving agent can plant or alter pages and backlog or goal files for later sessions. Tests: `tests/pi-sandbox/test-state.sh`.
- **tmux is a way out of the sandbox:** a pane is an ordinary shell on the host. Through it the agent can read every secret, write anywhere, use any network, make unsigned commits and call `git` without the wrapper. While `agents.tmux` is true, the sandbox guards against accidents, not against a misbehaving or prompt-injected agent, and the "cannot be turned off" gates hold only for direct use. Quarantine and GitHub's own rule still apply. Accepted by the repo owner; the narrower alternatives were a separate tmux server inside the sandbox or a per-launch switch.
- **ssh to any host:** the agent can log in wherever the keys in ssh-agent are accepted, including the machine that hosts this one, act there outside the sandbox, and send data to any server on port 22. It can also add or remove keys in the agent.
- **Allowed hosts are exfiltration channels:** the proxy does not inspect TLS. `api.github.com` in particular accepts uploads with any token the agent holds.
- **Denylist:** a secret in an unlisted place (for example `.env` in another repo, tokens in `mcp.json`) stays readable.
- **Writable repo is untrusted:** Makefiles, `.envrc`, new nested repos, and, in this dotfiles repo, shell config and the sandbox itself can be edited and later run unsandboxed. Review diffs.
- **Dotfiles repo as the chosen repo:** files hardlinked into `$HOME` become writable through it: `~/.ssh/config` (ProxyCommand), `~/.gnupg/gpg-agent.conf` (pinentry-program), `gpg.conf`, shell config and the sandbox files. Run pi elsewhere, or review those diffs before the next login or git call.
- **Kernel keyrings** (user and session) are not isolated; the sandbox does not hide keys held there.
- **Worktrees added during a session:** `config.worktree` is pinned for worktrees that exist at launch only. A new linked worktree can get one, which matters only if the host later runs git inside it.
- **`core.hooksPath` is global** when the tracked git config is deployed: tools that install into `.git/hooks` (for example `pre-commit install`) need the repo's own `core.hooksPath` or fail to take effect.
- **Quarantine snapshot:** it covers `refs/heads` and `refs/tags` only. Commits that exist only on other refs (for example `refs/custom/*`) are not checked by the host.
- **Unsigned commits pushed by the agent:** the agent can call the real git binary, skip the pre-push hook and push an unsigned commit to GitHub. The remote then has it, so the quarantine skips it. Only "Require signed commits" on GitHub (gate 4) stops this.
- **Remotes at a local path:** if a configured remote is a repository that the agent can write to (for example inside the chosen repo), the agent can publish an unsigned commit there and so avoid quarantine.
- **Hidden-share case on a real mount:** `test-hardening.sh` also runs it on a tmpfs mounted in a private user+mount namespace (`unshare -Urm`). A mount made by the host, such as a Parallels share or FUSE, is not covered.
- **Sockets outside `/run` and `/tmp`** that are not listed remain connectable.
- **Terminal:** the sandbox shares the controlling terminal (no `--new-session`, to keep job control); this relies on the kernel disabling legacy `TIOCSTI`.
- Proxy-honouring is not a control: the closed network namespace is.

## Alternatives Considered

### Multi-Criteria Comparison Matrix

| Criterion | bubblewrap (chosen) | OpenShell | firejail |
|---|---|---|---|
| DRV-01 Writes | High | High (isolated copy) | Medium |
| DRV-02 Secrets | Medium (denylist) | High | Medium |
| DRV-03 Egress | High | High | Medium |
| DRV-05 In place | High | Low | High |
| Reversibility | Two-way door | Two-way door | Two-way door |

### Option A: bubblewrap + proxy (chosen)
- **Why Chosen:** unprivileged, installed, no daemon.
- **Key Caveat:** we own the policy and proxy code.

### Option B: OpenShell (not adopted by default)
Findings from `openshell --help`, `policy --help`, `policy update --help`, `sandbox --help`, `sandbox create --help`, `sandbox upload --help`; no sandbox was created.
- **Writes:** sandboxes come from a container image or rootfs; the repo gets in via `--upload`/`download` (a copy, `.gitignore` applied) or driver mounts that need gateway opt-in.
- **Secrets:** `--provider` attaches credentials without giving the sandbox the real values, which is stronger than our readable auth file.
- **Network:** per-sandbox policy with endpoint rules (`host:port:access:protocol:enforcement`), per-binary and method/path rules, approval flow; stronger than our host allowlist.
- **Why Rejected:** needs a gateway and images, and copying the repo breaks in-place worktree work (DRV-05).

### Option C: firejail
- **Why Rejected:** setuid binary, not installed, egress filtering still needs our proxy. Assessed from general knowledge, not tested here.

### Option D: Landlock only
- **Why Rejected:** does not scrub env, hide processes or close UDP by itself (DRV-02, DRV-03).

## Revisit Criteria

- Signing or push is needed inside the sandbox.
- pi can use an OpenShell provider for model credentials.
- A secret is found readable.

## Evidence

- test: `tests/pi-sandbox/test-writes.sh`: repo-only writes, symlinks, worktrees, forged `.git`, both launch paths, fail-closed, opt-out
- test: `tests/pi-sandbox/test-secrets.sh`: credential files, sockets, env canaries, `/proc`
- test: `tests/pi-sandbox/test-state.sh`: stub `~/.claude.json`, writable session registry
- test: `tests/pi-sandbox/test-hardening.sh`: proxy-log symlink, credential coverage, `config.worktree`, hidden shares, quarantine edge cases
- test: `tests/pi-sandbox/test-network.sh`: allow and deny mode, direct IPv4/IPv6/UDP, DNS, IP literals, private targets
- manual: pi 1.11.0 with a fake key reached Anthropic through the proxy and got HTTP 401
- manual: real pi with real credentials (`--no-session -p`, personal profile) answered `pong` with empty stderr; no further state paths were needed
