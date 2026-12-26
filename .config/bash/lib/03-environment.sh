#!/bin/bash
# Core environment variables
# PHASE: env
# DEPENDENCIES: XDG_CACHE_HOME

# Set up GPG
GPG_TTY=$(tty)
export GPG_TTY

# Point gpg-agent (and its ssh interface) at this terminal so pinentry-tty
# prompts here, not on whichever tty the agent last saw (e.g. another tmux pane).
# Only with a real tty: outside one, `tty` prints "not a tty" and there is
# nothing to point at.
if [[ -t 0 ]] && command -v gpg-connect-agent >/dev/null 2>&1; then
  gpg-connect-agent updatestartuptty /bye >/dev/null 2>&1 || true
fi

# Use the running gpg-agent for SSH keys in every shell, so `ssh host "git push"`
# works. enabled/agentctl-integration.sh starts an agent if there is none.
_gpg_ssh_sock="${XDG_RUNTIME_DIR:-/run/user/$UID}/gnupg/S.gpg-agent.ssh"
[[ -S "$_gpg_ssh_sock" ]] && export SSH_AUTH_SOCK="$_gpg_ssh_sock"
unset _gpg_ssh_sock

# History file setup is handled in main bashrc
