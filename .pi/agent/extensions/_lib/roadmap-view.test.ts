// Run: bun test roadmap-view.test.ts
import { describe, expect, it } from "bun:test";
import { type RoadmapInput, renderRoadmap } from "./roadmap-view.ts";

const md = `# End-State
## Vision

From any idea, the human reaches a verified change. The machine does the rest.

## Key results
### O1. Intent is captured
- **KR-1.1** Parses — check: \`true\`
### O2. The car drives
- **KR-2.1** Picks red — check: \`true\`
- **KR-2.2** Stops — check: \`false\`
`;

const input: RoadmapInput = {
	md,
	approved: true,
	now: new Date("2026-11-21T00:00:00Z"),
	results: [
		{ id: "KR-1.1", exit: 0 },
		{ id: "KR-2.1", exit: 0 },
		{ id: "KR-2.2", exit: 1 },
	],
	goals: [
		{ id: "g-kr-1.1-parse", status: "closed", createdAt: "2026-11-01T00:00:00Z", lockedAt: "2026-11-02T00:00:00Z", closedAt: "2026-11-10T00:00:00Z", serves: "KR-1.1" },
		{ id: "g-kr-2.2-stop", status: "active", createdAt: "2026-11-11T00:00:00Z", lockedAt: "2026-11-12T00:00:00Z", closedAt: "", serves: "KR-2.2" },
	],
	backlogOpen: 42,
};
const plain = (o: Partial<Parameters<typeof renderRoadmap>[1]> = {}) =>
	renderRoadmap(input, { width: 80, collapsed: new Set(), ...o }).lines;

describe("renderRoadmap", () => {
	it("opens on the vision at the top of the spine", () => {
		const l = plain();
		expect(l[0]).toBe("┌─ ▾ ◆ VISION");
		expect(l[1]).toBe("│    From any idea, the human reaches a verified change.");
	});

	it("shows each objective with a mini bar and score, its key results and serving goals", () => {
		const l = plain();
		expect(l).toContain("├─ ▾ O2. The car drives  █████░░░░░ 1/2");
		expect(l).toContain("│    ✗ KR-2.2 Stops");
		expect(l).toContain("│      ↳ g-kr-2.2-stop ▶ active");
	});

	it("collapses a node to its head line", () => {
		const l = plain({ collapsed: new Set(["O2"]) });
		expect(l).toContain("├─ ▸ O2. The car drives  █████░░░░░ 1/2");
		expect(l.some((x) => x.includes("KR-2.1"))).toBe(false);
	});

	it("draws a goal gantt: earlier goals start further left, closed ends ●, active ends ▶", () => {
		const l = plain();
		const a = l.find((x) => x.includes("g-kr-1.1-parse") && /[░█]/.test(x) && x.includes("●"))!;
		const b = l.find((x) => x.includes("g-kr-2.2-stop") && /[░█]/.test(x) && x.includes("▶"))!;
		const start = (s: string) => s.search(/[░█]/);
		expect(start(a)).toBeLessThan(start(b));
		expect(a).toMatch(/░█+●/); // drafting, then locked until closed
		expect(l.some((x) => x.startsWith("├─ ▾ GOALS") && x.includes("2 · 1 active · 1 closed"))).toBe(true);
	});

	it("shows the backlog as a number", () => {
		expect(plain()).toContain("├─ ▾ BACKLOG  42 open");
	});

	it("anchors overall progress and the next hop at the bottom", () => {
		const l = plain();
		expect(l.at(-2)).toBe("└─ ◐ END STATE · 2/3 █████████████░░░░░░░ 67% · 1 goal active");
		expect(l.at(-1)).toBe("→ Next: drive KR-2.2");
	});

	it("marks key results pending while checks run", () => {
		const l = renderRoadmap({ ...input, results: undefined }, { width: 80, collapsed: new Set() }).lines;
		expect(l).toContain("│    ◌ KR-1.1 Parses");
		expect(l.at(-1)).toBe("→ Next: checking key results…");
	});

	it("never exceeds the width and returns one node key per head line", () => {
		const r = renderRoadmap(input, { width: 40, collapsed: new Set() });
		expect(r.lines.every((x) => [...x].length <= 40)).toBe(true);
		expect(r.heads.map((h) => h.key)).toEqual(["vision", "O1", "O2", "goals", "backlog"]);
		expect(r.lines[r.heads[2].line]).toContain("O2.");
	});

	it("paints soft tones without changing the text", () => {
		const r = renderRoadmap(input, { width: 80, collapsed: new Set(), paint: (t, s) => `<${t}>${s}</>` });
		expect(r.lines.some((x) => x.includes("<success>✓</>"))).toBe(true);
		expect(r.lines.some((x) => x.includes("<error>✗</>"))).toBe(true);
	});

	it("highlights the cursor node", () => {
		const r = renderRoadmap(input, { width: 80, collapsed: new Set(), cursor: "O1", paint: (t, s) => `<${t}>${s}</>` });
		expect(r.lines[r.heads[1].line]).toContain("<accent>");
	});
});

describe("renderRoadmap gantt at scale", () => {
	const many = Array.from({ length: 15 }, (_, i) => ({
		id: `g-${String(i).padStart(2, "0")}`, status: "closed", createdAt: `2026-11-${String(i + 1).padStart(2, "0")}T00:00:00Z`,
		lockedAt: `2026-11-${String(i + 1).padStart(2, "0")}T06:00:00Z`, closedAt: `2026-11-${String(i + 2).padStart(2, "0")}T00:00:00Z`,
	}));
	it("shows only the most recent goals and counts the rest", () => {
		const l = renderRoadmap({ ...input, goals: many }, { width: 80, collapsed: new Set() }).lines;
		expect(l).toContain("│    + 3 earlier goals");
		expect(l.some((x) => x.includes("g-02 "))).toBe(false);
		expect(l.some((x) => x.includes("g-03 "))).toBe(true);
	});
	it("draws a never-locked draft as all drafting", () => {
		const draft = { id: "g-draft", status: "draft", createdAt: "2026-11-01T00:00:00Z", closedAt: "" };
		const row = renderRoadmap({ ...input, goals: [draft] }, { width: 80, collapsed: new Set() }).lines.find((x) => x.includes("g-draft") && x.includes("○"))!;
		expect(row).toMatch(/░+○/);
		expect(row).not.toContain("█");
	});
});
