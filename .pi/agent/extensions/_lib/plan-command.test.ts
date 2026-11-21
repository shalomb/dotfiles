import { expect, test } from "bun:test";
import { buildPlanInstructions } from "./plan-roadmap";

const doc = "# D\n\n- **KR-1.1** a — check: `true`\n\n## Approval\nApproved: abc\n";
const handoff = "## Q1 [x] -- t\n  [x] A. Use bun\n";

test("unknown status is red: no replan offer", () => {
	const r = buildPlanInstructions({ doc, handoffText: handoff });
	expect(r.offered).toBe(false);
});

test("all green offers replan", () => {
	const r = buildPlanInstructions({ doc, handoffText: handoff, green: { "KR-1.1": true } });
	expect(r.offered).toBe(true);
	expect(r.notice).toContain("replan");
});

test("instructions carry handoff, Approved guard and goal_propose", () => {
	const t = buildPlanInstructions({ doc, handoffText: handoff }).instructions;
	expect(t).toContain("Use bun");
	expect(t).toContain("Approved");
	expect(t).toContain("goal_propose");
	expect(t).toContain("first red new KR");
});

test("missing handoff still yields instructions", () => {
	expect(buildPlanInstructions({ doc }).instructions).toContain("No handoff available");
});

test("all-zero krStatus exits lead to offered=true; any non-zero stays red", async () => {
	const { planWithStatus } = await import("./plan-roadmap");
	const ok = await planWithStatus({ doc, handoffText: handoff, run: async () => ({ exit: 0, out: "" }) });
	expect(ok.offered).toBe(true);
	const bad = await planWithStatus({ doc, handoffText: handoff, run: async () => ({ exit: 1, out: "" }) });
	expect(bad.offered).toBe(false);
	expect(bad.red).toEqual(["KR-1.1"]);
});

import { renderRound } from "./grill";

test("readHandoff parses TERMS exactly as grill.ts renders them", () => {
	const long = "word ".repeat(14).trim();
	const text = renderRound(
		{
			topic: "t",
			stance: "long-horizon",
			questions: [{ id: "a", title: "T", context: ["c"], options: [{ label: "X", tradeoff: "t" }, { label: "Y", tradeoff: "t" }], recommended: 0 }],
			terms: [
				{ term: "Device", definition: "a phone or tablet", avoid: ["gadget", "unit"] },
				{ term: "Sync conflict" },
				{ term: "Wrapped", definition: `${long} note: ${long} end` },
			],
		},
		1,
	);
	const terms = buildPlanInstructions({ doc, handoffText: text }).instructions;
	expect(terms).toContain("Device: a phone or tablet");
	expect(terms).not.toContain("Sync conflict");
	expect(terms).not.toContain("not sure");
	expect(terms).not.toContain("Avoid");
	expect(terms).not.toMatch(/^\s*- note:/m);
});
