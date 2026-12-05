#!/usr/bin/env bash
# Tests for .local/bin/pi-brief-pick (Ctrl+G brief picker). Stubs fzf and the editor; no tmux needed.
# Run: bash tests/pi-brief-pick.sh
set -uo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
SUT=$ROOT/.local/bin/pi-brief-pick
pass=0 fail=0
ok() { if eval "$2"; then pass=$((pass + 1)); echo "ok   $1"; else fail=$((fail + 1)); echo "FAIL $1"; fi; }

setup() {
	T=$(mktemp -d)
	mkdir -p "$T/bin" "$T/tpl" "$T/s"
	printf -- '---\nkind: objective\ndescription: Set up a new objective\n---\n## Outcome\n' >"$T/tpl/objective.md"
	printf -- '---\nkind: bug\ndescription: Something is broken\n---\n## Symptom\n' >"$T/tpl/bug.md"
	# fzf stub: record the menu, print the first line matching $PICK (empty PICK = Esc)
	cat >"$T/bin/fzf" <<-'EOF'
	#!/usr/bin/env bash
	cat >"$MENU"
	[[ -n ${PICK:-} ]] || exit 130
	rg -m1 -- "$PICK" "$MENU"
	EOF
	# editor stub: record argv
	cat >"$T/bin/ed-stub" <<-'EOF'
	#!/usr/bin/env bash
	printf '%s\n' "$@" >"$EDARGS"
	EOF
	chmod +x "$T/bin/"*
	export PATH="$T/bin:$PATH" MENU=$T/menu EDARGS=$T/edargs PI_GRILL_VIM=ed-stub
}
run() { "$SUT" --templates "$T/tpl" --vim /a/brief.vim "$@"; }

setup
PICK=objective run "$T/s/brief.md"; rc=$?
ok "template pick exits 0" '[[ $rc == 0 ]]'
ok "template is copied to the target" 'cmp -s "$T/tpl/objective.md" "$T/s/brief.md"'
ok "editor opens the target with brief.vim" '[[ $(cat "$EDARGS") == $'"'"'-S\n/a/brief.vim\n'"'"'"$T/s/brief.md" ]]'
ok "menu shows template descriptions" 'rg -q "Set up a new objective" "$MENU"'
ok "no current entry without --current" '! rg -q "current brief" "$MENU"'

echo "## Outcome
mine" >"$T/s/brief.md"
PICK="current brief" run --current "$T/s/brief.md"; rc=$?
ok "current entry is listed first" '[[ $(head -1 "$MENU") == *"current brief"* ]]'
ok "picking current keeps the brief" 'rg -q mine "$T/s/brief.md"'
ok "picking current opens the editor" '[[ $(tail -1 "$EDARGS") == "$T/s/brief.md" ]]'

PICK=bug run --current "$T/s/brief.md"; rc=$?
ok "a new template replaces the brief" 'rg -q Symptom "$T/s/brief.md"'
ok "the old brief is kept as brief.1.md" 'rg -q mine "$T/s/brief.1.md"'

rm -f "$EDARGS"; cp "$T/s/brief.md" "$T/before"
PICK= run --current "$T/s/brief.md"; rc=$?
ok "Esc exits non-zero" '[[ $rc != 0 ]]'
ok "Esc leaves the brief untouched" 'cmp -s "$T/before" "$T/s/brief.md"'
ok "Esc does not open the editor" '[[ ! -e $EDARGS ]]'

rm -f "$T/s/"*; printf -- '---\nkind: behaviour\n---\n# Branch brief\n' >"$T/sugg.md"
PICK="suggested" run --suggest "$T/sugg.md" "$T/s/brief.md"; rc=$?
ok "suggestion is listed first" '[[ $(head -1 "$MENU") == *"suggested"* ]]'
ok "picking the suggestion copies it to the target" 'cmp -s "$T/sugg.md" "$T/s/brief.md"'
ok "picking the suggestion opens the editor" '[[ $rc == 0 && $(tail -1 "$EDARGS") == "$T/s/brief.md" ]]'

rm -rf "$T"
echo "pass=$pass fail=$fail"
[[ $fail == 0 ]]
