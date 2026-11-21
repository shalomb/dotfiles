// Run: bun test card.test.ts
import { describe, expect, it } from "bun:test";
import { buildCardPrompt, CARD_TYPES, parseCardArgs, renderCard, validateCard } from "./card.ts";

describe("parseCardArgs", () => {
	it("defaults to summary", () => {
		expect(parseCardArgs("")).toEqual({ type: "summary" });
	});
	it("accepts each type, case-insensitively", () => {
		expect(parseCardArgs("scorecard").type).toBe("scorecard");
		expect(parseCardArgs(" TLDR ").type).toBe("tldr");
	});
	it("rejects unknown types", () => {
		expect(parseCardArgs("report")).toEqual({ error: expect.stringContaining("summary|scorecard|tldr") });
	});
});

describe("validateCard", () => {
	it("requires gaps on every type", () => {
		expect(validateCard({ type: "tldr", line: "x" } as any)).toMatch(/gaps/);
	});
	it("requires type-specific fields", () => {
		expect(validateCard({ type: "summary", gaps: "none" } as any)).toMatch(/what/);
		expect(validateCard({ type: "scorecard", gaps: "none", metrics: [] } as any)).toMatch(/metrics/);
		expect(validateCard({ type: "tldr", gaps: "none" } as any)).toMatch(/line/);
	});
	it("accepts valid cards", () => {
		expect(validateCard({ type: "tldr", line: "ok", gaps: "none" })).toBeUndefined();
	});
});

describe("renderCard", () => {
	const widthsOk = (s: string) => new Set(s.split("\n").map((l) => [...l].length)).size === 1;

	it("renders an aligned summary box", () => {
		const out = renderCard(
			{ type: "summary", what: "Grant maintain", result: "180 ok, 4 failed", how: "gh api", gaps: "invites unchecked" },
			60,
		);
		expect(out).toContain("SUMMARY");
		expect(out).toContain("Grant maintain");
		expect(out).toContain("invites unchecked");
		expect(widthsOk(out)).toBe(true);
		const lines = out.split("\n");
		expect(lines[lines.length - 1]).toContain("SUMMARY");
	});

	it("wraps long text within width", () => {
		const out = renderCard({ type: "summary", what: "word ".repeat(60), result: "r", how: "h", gaps: "none" }, 40);
		expect(widthsOk(out)).toBe(true);
		expect(Math.max(...out.split("\n").map((l) => [...l].length))).toBeLessThanOrEqual(40);
	});

	it("scorecard computes percentages and bars", () => {
		const out = renderCard(
			{
				type: "scorecard",
				title: "grants",
				metrics: [
					{ label: "Succeeded", value: 180, total: 184 },
					{ label: "Failed", value: 4, total: 184 },
					{ label: "Attempted", value: 184 },
				],
				verified: false,
				gaps: "none",
			},
			60,
		);
		expect(out).toContain("97.8%");
		expect(out).toContain("2.2%");
		expect(out).toContain("█");
		expect(out).toMatch(/Verified.*no/);
		expect(widthsOk(out)).toBe(true);
	});

	it("tldr is a single line with gaps marked", () => {
		const out = renderCard({ type: "tldr", line: "180 ok, 4 failed", gaps: "invites unverified" }, 80);
		expect(out).toBe("TL;DR  180 ok, 4 failed  (unverified: invites unverified)");
	});

	it("tldr omits the marker when gaps is none", () => {
		expect(renderCard({ type: "tldr", line: "done", gaps: "none" }, 80)).toBe("TL;DR  done");
	});
});

describe("buildCardPrompt", () => {
	it("tells the model to call the card tool and not do new work", () => {
		const p = buildCardPrompt("scorecard");
		expect(p).toContain("card");
		expect(p).toContain("scorecard");
		expect(p).toMatch(/do not run|no new/i);
		expect(p).toMatch(/unverified/i);
	});
});

describe("registry: status and index", () => {
	const widthsOk = (s: string) => new Set(s.split("\n").map((l) => [...l].length)).size === 1;

	it("parses the new types", () => {
		expect(parseCardArgs("status").type).toBe("status");
		expect(parseCardArgs("index").type).toBe("index");
		expect(parseCardArgs("nope")).toEqual({ error: expect.stringContaining("status") });
	});

	it("CARD_TYPES lists every registered type", () => {
		expect([...CARD_TYPES].sort()).toEqual(["index", "scorecard", "status", "summary", "tldr"]);
	});

	it("status renders a text badge (no emoji) and all rows", () => {
		const out = renderCard(
			{ type: "status", title: "grant", state: "partial", done: "180/184", blocked: "4 archived", unknown: "invites", next: "unarchive", gaps: "none" },
			60,
		);
		expect(out).toContain("STATUS: grant");
		expect(out).toContain("[PARTIAL]");
		for (const k of ["Done", "Blocked", "Unknown", "Next", "Gaps"]) expect(out).toContain(k);
		expect(out).not.toMatch(/\p{Extended_Pictographic}/u);
		expect(widthsOk(out)).toBe(true);
		const lines = out.split("\n");
		expect(lines[lines.length - 1]).toContain("STATUS: grant [PARTIAL]");
	});

	it("status validates state and required fields", () => {
		expect(validateCard({ type: "status", state: "weird", done: "x", next: "y", gaps: "none" } as any)).toMatch(/state/);
		expect(validateCard({ type: "status", state: "ok", next: "y", gaps: "none" } as any)).toMatch(/done/);
		expect(validateCard({ type: "status", state: "ok", done: "x", next: "y", gaps: "none" } as any)).toBeUndefined();
	});

	it("status shows '-' for omitted blocked/unknown", () => {
		const out = renderCard({ type: "status", state: "ok", done: "all", next: "ship", gaps: "none" } as any, 60);
		expect(out).toMatch(/Blocked\s+-/);
		expect(out).toMatch(/Unknown\s+-/);
	});

	it("index renders what/where/how/output/gaps", () => {
		const out = renderCard(
			{ type: "index", what: "maintain grant", where: "oneTakeda/insight-center-*", how: "/tmp/grant.sh", output: "/tmp/grant.out", gaps: "invites unchecked" },
			60,
		);
		expect(out).toContain("INDEX");
		for (const k of ["What", "Where", "How", "Output", "Gaps"]) expect(out).toContain(k);
		expect(widthsOk(out)).toBe(true);
	});

	it("index requires what/where/how/output", () => {
		expect(validateCard({ type: "index", what: "a", where: "b", how: "c", gaps: "none" } as any)).toMatch(/output/);
	});

	it("prompts mention each type's fields", () => {
		expect(buildCardPrompt("status")).toMatch(/state/);
		expect(buildCardPrompt("index")).toMatch(/where/);
	});
});
