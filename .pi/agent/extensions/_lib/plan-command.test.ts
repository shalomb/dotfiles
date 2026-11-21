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
