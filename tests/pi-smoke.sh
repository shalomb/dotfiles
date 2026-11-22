#!/usr/bin/env bash
# AGENT_CONTEXT: real-launch smoke test for pi with the deployed extensions (no stubs, no LLM turn).
# ARCHITECTURE: private tmux server (-L pismoke) so the user's sessions are untouched; pi --no-session in the repo.
# DESIGN_PATTERN: poll the pane for ready signals with timeouts; assert pi survives each slash command.
# Run: bash tests/pi-smoke.sh   (needs tmux and the pi() shell function from bashrc)
set -euo pipefail

SOCK=pismoke
T=(tmux -L "$SOCK")
CWD=${PI_SMOKE_CWD:-$HOME/.config/dotfiles}
fail() { echo "FAIL: $*"; "${T[@]}" capture-pane -p -S -200 -t s 2>/dev/null | rg -v '^\s*$' | tail -20 || true; exit 1; }
pass() { echo "ok  - $*"; }
cleanup() { "${T[@]}" kill-server 2>/dev/null || true; }
trap cleanup EXIT

screen() { "${T[@]}" capture-pane -p -t s; }
history() { "${T[@]}" capture-pane -p -S - -t s; }
# wait_for <regex> <tries of 0.5s>
wait_for() { for _ in $(seq 1 "$2"); do sleep 0.5; screen | rg -q -- "$1" && return 0; history | rg -q 'PI_EXIT=' && return 1; done; return 1; }
alive() { ! history | rg -q 'PI_EXIT=|uncaughtException'; }

cleanup
"${T[@]}" -f /dev/null new-session -d -s s -x 160 -y 50 -c "$CWD" \
	"bash -ic 'pi --no-session; echo PI_EXIT=\$?; sleep 120'"

wait_for '^~.*\(' 60 || fail "pi did not reach its editor"
alive || fail "pi crashed on startup"
history | rg -qi 'failed to load extension|extension error' && fail "an extension failed to load"
pass "pi starts with the deployed extensions"

"${T[@]}" send-keys -t s '/map'; sleep 0.3; "${T[@]}" send-keys -t s Enter
wait_for 'END STATE' 30 || fail "/map did not render"
screen | rg -q '◆ VISION' || fail "/map has no vision node"
pass "/map renders the roadmap"

sleep 3
alive || fail "pi crashed while /map ran key-result checks"
pass "pi survives /map background checks"

"${T[@]}" send-keys -t s q
for _ in $(seq 1 10); do sleep 0.3; screen | rg -q 'END STATE' || break; done
screen | rg -q 'END STATE' && fail "q did not close /map"
alive || fail "pi died closing /map"
pass "q closes /map and pi keeps running"
