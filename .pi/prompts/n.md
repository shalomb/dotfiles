---
description: Start or resume the car — drive toward the end-state until a stop (bootstrap)
---
Drive toward `docs/explanation/end-state-evolution.md` hop after hop. Read `.pi/agent/drive-rules.md` once per
session, and again after a compaction or when its hash changes. Never change the key results.

**Before the first hop (and after any stop):**
1. `rg '^- \*\*KR-' docs/explanation/end-state-evolution.md | sha256sum | cut -c1-16` vs the `Approved:` line.
   Mismatch → ask "Approve these key results (hash <h>)?". Yes → write `Approved: <date> <h>`, commit alone with
   `Approved-By: human (in session)`. Otherwise STOP.
2. Apply any note the human left.

**Each hop:**
1. `timeout 1200 bun .pi/agent/extensions/_lib/next-hop.ts --context <your context %>` ends with `drive KR-n.m`
   or `stop <reason>`. Obey it.
2. Drive the first red key result with the `drive` skill; commit each green step.
3. Re-run its check. Green → trailers `Serves`, `Road`, `Check`, `Check-Base`, `Check-Head`, `Gate`, `Lesson`.

At a stop show a `scorecard` and a `status` card, then `⛔ STOP <kind> · where: <n>/<m> green · needs: <decision>`.
