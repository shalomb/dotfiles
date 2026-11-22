// Run: bun test end-state-map.test.ts
import { describe, expect, it } from "bun:test";
import { renderEndStateMap } from "./end-state-map.ts";

const md = `# End-State
## Key results
### O1. Intent is captured
- **KR-1.1** Parses — check: \`true\`
### O2. The car drives
- **KR-2.1** Picks red — check: \`true\`
- **KR-2.2** Stops — check: \`false\`
### O3. Sensors
- **KR-3.1** Clean tmp — check: \`x\`
`;
const results = [
	{ id: "KR-1.1", exit: 0 },
	{ id: "KR-2.1", exit: 0 },
	{ id: "KR-2.2", exit: 1 },
	{ id: "KR-3.1", exit: 127 },
];

describe("renderEndStateMap", () => {
	const lines = renderEndStateMap(md, results, { approved: true }).split("\n");

	it("one spine node per objective with its score", () => {
		expect(lines[0]).toBe("┌─ O1. Intent is captured  1/1");
		expect(lines).toContain("├─ O2. The car drives  1/2");
	});
	it("marks each key result green, red or blocked", () => {
		expect(lines).toContain("│    ✓ KR-1.1 Parses");
		expect(lines).toContain("│    ✗ KR-2.2 Stops");
		expect(lines).toContain("│    ⊘ KR-3.1 Clean tmp");
	});
	it("anchors overall progress then the next hop at the bottom", () => {
		expect(lines.at(-2)).toBe("└─ ◐ END STATE · 2/4 ██████████░░░░░░░░░░ 50%");
		expect(lines.at(-1)).toBe("→ Next: blocked check on KR-3.1");
	});
	it("names the first red key result as the next hop", () => {
		const out = renderEndStateMap(md, results.map((r) => (r.exit === 127 ? { ...r, exit: 0 } : r)), { approved: true });
		expect(out.split("\n").at(-1)).toBe("→ Next: drive KR-2.2");
	});
	it("arrives when all green, and flags an unapproved hash", () => {
		const green = results.map((r) => ({ ...r, exit: 0 }));
		expect(renderEndStateMap(md, green, { approved: true })).toContain("└─ ● END STATE · 4/4 ████████████████████ 100%\n→ Next: arrived");
		expect(renderEndStateMap(md, green, { approved: false }).split("\n").at(-1)).toBe("→ Next: re-approve the key-result hash");
	});
});

it("truncates key-result lines to the given width so the spine never wraps", () => {
	const out = renderEndStateMap(md.replace("Picks red", "Picks the first red key result and drives on"), results, { approved: true, width: 30 });
	const line = out.split("\n").find((l) => l.includes("KR-2.1"))!;
	expect(line).toBe("│    ✓ KR-2.1 Picks the first…");
	expect([...line].length).toBe(30);
});
