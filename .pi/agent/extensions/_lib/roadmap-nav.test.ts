// Run: bun test roadmap-nav.test.ts
import { expect, it } from "bun:test";
import { initialCollapsed, navigate, type NavState } from "./roadmap-nav.ts";

const heads = [{ key: "vision", line: 0 }, { key: "O1", line: 3 }, { key: "O2", line: 6 }, { key: "goals", line: 30 }];
const s0: NavState = { cursor: "vision", collapsed: new Set(), scroll: 0 };

it("starts with all-green objectives collapsed", () => {
	const c = initialCollapsed({ O1: [0], O2: [0, 1] });
	expect([...c]).toEqual(["O1"]);
});
it("moves the cursor between nodes and clamps at the ends", () => {
	expect(navigate(s0, "down", heads, 10).cursor).toBe("O1");
	expect(navigate(s0, "up", heads, 10).cursor).toBe("vision");
});
it("toggles, collapses all and expands all", () => {
	expect(navigate(s0, "toggle", heads, 10).collapsed.has("vision")).toBe(true);
	expect(navigate(s0, "collapse-all", heads, 10).collapsed.size).toBe(4);
	expect(navigate({ ...s0, collapsed: new Set(["O1"]) }, "expand-all", heads, 10).collapsed.size).toBe(0);
});
it("scrolls so the cursor head stays visible", () => {
	const s = navigate({ ...s0, cursor: "O2" }, "down", heads, 10);
	expect(s.cursor).toBe("goals");
	expect(s.scroll).toBe(21);
});
it("closes on quit", () => {
	expect(navigate(s0, "quit", heads, 10).closed).toBe(true);
});
