#!/usr/bin/env bats
# pi-find on PATH is a thin wrapper: it runs the CLI that sessions-system publishes into the pi agent dir.
WRAPPER="$BATS_TEST_DIRNAME/../../.local/bin/pi-find"

setup() {
  export HOME="$BATS_TEST_TMPDIR/home"
  mkdir -p "$HOME/.pi/agent/sessions-system/bin"
  printf '#!/bin/bash\necho "published $*"\n' >"$HOME/.pi/agent/sessions-system/bin/pi-find"
  chmod +x "$HOME/.pi/agent/sessions-system/bin/pi-find"
}

@test "pi-find runs the published sessions-system CLI with its arguments" {
  run "$WRAPPER" --ref '#295'
  [ "$status" -eq 0 ]
  [ "$output" = "published --ref #295" ]
}

@test "pi-find says how to fix it when sessions-system is not published" {
  rm -r "$HOME/.pi/agent/sessions-system"
  run "$WRAPPER" --help
  [ "$status" -eq 1 ]
  [[ "$output" == *"just publish"* ]]
}
