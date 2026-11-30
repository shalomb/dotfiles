#!/bin/bash
# .config/nginx-idun/INIT: restores the http://idun/ nginx config (agent-skills
# server, docs-system TLS origin, agent-skills.d snippets) from root/etc.
set -u
repo=$(cd "$(dirname "$0")/.." && pwd)
INIT="${INIT:-$repo/.config/nginx-idun/INIT}"
fail=0
check() { if eval "$2"; then echo "ok   - $1"; else echo "FAIL - $1"; fail=1; fi; }

out=$(DRY_RUN=1 bash "$INIT" 2>&1); rc=$?
check "dry run exits 0" "[[ $rc -eq 0 ]]"
for f in conf.d/agent-skills.conf conf.d/00-docs-views.conf conf.d/docs-system-idun-tls.conf \
         agent-skills.d/markdown-viewer.conf agent-skills.d/fs.conf agent-skills.d/hub.conf \
         agent-skills.d/docs.conf agent-skills.d/doc-live.conf agent-skills.d/canvas.conf; do
  check "deploys $f" "rg -q 'install .*root/etc/nginx/$f /etc/nginx/$f' <<<\"\$out\""
done
check "validates (nginx -t) before reload" \
  "[[ \$(rg -n 'nginx -t' <<<\"\$out\" | cut -d: -f1) -lt \$(rg -n 'reload nginx' <<<\"\$out\" | cut -d: -f1) ]]"
check "never deploys or stores a TLS key" "! rg -q '\\.key' <<<\"\$out\" && [[ -z \$(fd -e key -e pem . '$repo/root/etc/nginx') ]]"
check "does not install packages itself" "! rg -q '\\bapt' <<<\"\$out\""

# Managed files: the access properties we rely on, asserted on the source of truth.
srv="$repo/root/etc/nginx/conf.d/agent-skills.conf"
check "server denies all but loopback, Parallels, tailnet" \
  "rg -q 'allow 10\\.211\\.55\\.0/24;' '$srv' && rg -q 'allow 100\\.64\\.0\\.0/10;' '$srv' && rg -q 'deny all;' '$srv'"
check "dot paths are not found" "rg -qF 'location ~ \"(^|/)\\.\"' '$srv'"
check "/fs/ refuses symlinks" "rg -q 'disable_symlinks on' '$repo/root/etc/nginx/agent-skills.d/fs.conf'"

# Drift: CHECK=1 diffs the repo against the live /etc and exits non-zero on drift.
check "CHECK=1 reports no drift against live /etc" "CHECK=1 bash '$INIT' >/dev/null 2>&1"
exit $fail
