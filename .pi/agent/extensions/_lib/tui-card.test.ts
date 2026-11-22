// Run: bun test tui-card.test.ts
import { describe, expect, it } from "bun:test";
import { renderInvertedCard, type InvertedCardSection } from "./tui-card.ts";

describe("renderInvertedCard", () => {
	it("renders sections in bottom-anchored order with bottom header and action", () => {
		const sections: InvertedCardSection[] = [
			{ title: "Specs", items: ["docs/spec-1.md"], glyph: "↗" },
			{ title: "Scope", items: ["src/core/", "src/cli/"], glyph: "▸" },
			{ title: "Anti-goals", items: ["Do not break compatibility"], glyph: "✗" },
			{ title: "Done-check", items: ["$ bun test", "★ Outcome Check: test -f result.json"] },
		];

		const card = renderInvertedCard({
			status: "active",
			statusLabel: "LOCKED",
			statusGlyph: "●",
			id: "g-kr-1.1-first-hop",
			outcome: "All key results parse and validate cleanly.",
			sections,
			nextAction: "/goal done when green; /goal unlock to change",
		});

		const lines = card.split("\n");

		// Top line starts the card
		expect(lines[0]).toMatch(/^┌─/);

		// Specs (metadata) should appear near the top
		const specsIdx = lines.findIndex((l) => l.includes("Specs"));
		const checkIdx = lines.findIndex((l) => l.includes("Done-check"));
		const outcomeIdx = lines.findIndex((l) => l.includes("All key results parse"));
		const footerIdx = lines.findIndex((l) => l.includes("LOCKED · g-kr-1.1-first-hop"));
		const actionIdx = lines.findIndex((l) => l.includes("Next: /goal done when green"));

		expect(specsIdx).toBeGreaterThanOrEqual(0);
		expect(checkIdx).toBeGreaterThan(specsIdx);
		expect(outcomeIdx).toBeGreaterThan(checkIdx);
		expect(footerIdx).toBeGreaterThan(outcomeIdx);
		expect(actionIdx).toBeGreaterThan(footerIdx);

		// Bottom line closes the card
		expect(lines[lines.length - 2]).toMatch(/^└─/);
	});

	it("renders an inverted status badge with HUD status bar", () => {
		const card = renderInvertedCard({
			status: "closed",
			statusLabel: "CLOSED",
			statusGlyph: "✔",
			id: "g-kr-1.1",
			outcome: "Outcome verified.",
			sections: [],
			closedInfo: "2026-11-20 by check",
		});
		expect(card).toContain("Closed 2026-11-20 by check");
		expect(card).toContain("✔ CLOSED · g-kr-1.1");
	});
});

describe("renderInvertedCard scannability", () => {
	const card = renderInvertedCard({
		status: "active",
		statusLabel: "LOCKED",
		statusGlyph: "●",
		id: "g-x",
		outcome: "Do the thing.",
		sections: [
			{ title: "Scope", items: ["a/", "b/"], glyph: "▸" },
			{ title: "Specs", items: [] },
			{ title: "Notes", items: ["plain"] },
		],
		nextAction: "/goal done",
	});
	const lines = card.split("\n");

	it("opens on the first section, not a generic header bar", () => {
		expect(lines[0]).toBe("┌─ Scope (2)");
		expect(card).not.toContain("Context & Details");
	});
	it("collapses an empty section to one line", () => {
		expect(lines).toContain("├─ Specs: none");
		expect(card).not.toContain("(none)");
	});
	it("bullets every item and separates sections with a bare spine line", () => {
		expect(lines).toContain("│    ▸ a/");
		expect(lines).toContain("│    · plain");
		expect(lines.filter((l) => l === "│").length).toBe(4);
	});
});
