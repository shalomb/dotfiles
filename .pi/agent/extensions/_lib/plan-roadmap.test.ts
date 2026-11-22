// Run: bun test ./plan-roadmap.test.ts   (from .pi/agent/extensions/_lib)
// Spec: /plan closes the loop vision -> goal (docs/plans/goal-workflow/decision-tree.md rows plan.*).
// RED: ./plan-roadmap.ts does not exist yet. Pure module: text in, text/values out; no fs, no TUI.
import { expect, test } from "bun:test";
import { renderRound } from "./grill";
import { keyResultsHash, parseKeyResults } from "./plan-kr";
import { draftFirstGoal, offerReplan, proposeRoadmap, readHandoff, replanPrompt } from "./plan-roadmap";

const DOC = [
	"# End-State", "", "## Vision", "Ship it.", "", "## Key results", "",
	"### O1. Intent is captured", "",
	"- **KR-1.1** Intent file exists — check: `test -f intent.md`",
	"- **KR-1.2** Intent is linted — check: `bun test ./lint.test.ts`", "",
	"### O2. The car drives", "",
	"- **KR-2.1** Drive resumes — check: `bun test ./drive.test.ts`", "",
	"## Approval", "", "Approved: 2026-01-01 ", "",
].join("\n");
const APPROVED = `Approved: 2026-01-01 ${keyResultsHash(DOC)}`;
const DOC_APPROVED = DOC.replace("Approved: 2026-01-01 ", APPROVED);

// Real /grill-me session file, built with grill.ts's own renderRound so the format cannot drift.
// The recommended option is the ticked one ("[x]"), i.e. the answer the human accepted.
// readHandoff(text|undefined) -> { found, decisions, terms }:
//   decisions = label of the ticked option of each "## Qn [id] -- title" block (label only: no letter, no "(RECOMMENDED)", no tradeoff);
//   terms     = each "## TERMS" entry as "Term: definition"; REVIEW body and unticked options are ignored.
const HANDOFF = renderRound({
	topic: "next horizon", stance: "long-horizon",
	questions: [
		{ id: "order", title: "What ships first?", context: ["Registry and dashboard compete for the same quarter."],
			options: [{ label: "Dashboard first", tradeoff: "Visible sooner." }, { label: "Ship the registry before the dashboard", tradeoff: "Dashboard needs it." }], recommended: 1 },
		{ id: "importer", title: "What happens to the importer?", context: ["Nothing calls it any more."],
			options: [{ label: "Keep the legacy importer", tradeoff: "Costs upkeep." }, { label: "Drop the legacy importer", tradeoff: "Breaks old exports." }], recommended: 1 },
	],
	terms: [{ term: "Beacon", definition: "a signed liveness ping" }],
	review: "DRAFT HANDOFF: registry first, importer dropped.",
}, 1);

const NEW = [
	{ title: "Registry is trustworthy", krs: [
		{ sentence: "Registry lists every session", check: "bun test ./registry.test.ts" },
		{ sentence: "Beacons are signed", check: "bun test ./beacon.test.ts" },
	] },
	{ title: "Importer is gone", krs: [{ sentence: "No importer remains", check: "test ! -e importer.ts" }] },
];

// Scenario: replan is offered only when every key result is green
test("offers replan when all key results are green", () => {
	expect(offerReplan([{ id: "KR-1.1", green: true }, { id: "KR-2.1", green: true }])).toBe(true);
	expect(offerReplan([{ id: "KR-1.1", green: true }, { id: "KR-2.1", green: false }])).toBe(false);
	expect(offerReplan([])).toBe(false);
});

// Scenario: the grill handoff steers the replan proposal
test("reads the grill handoff before drafting", () => {
	const h = readHandoff(HANDOFF);
	expect(h.found).toBe(true);
	expect(h.decisions).toEqual(["Ship the registry before the dashboard", "Drop the legacy importer"]);
	expect(h.terms).toEqual(["Beacon: a signed liveness ping"]);
	const p = replanPrompt({ doc: DOC, handoff: h });
	expect(p).toContain("Ship the registry before the dashboard");
	expect(p).toContain("Beacon");
	expect(h.decisions.join()).not.toMatch(/Dashboard first|RECOMMENDED|Visible sooner/);
	const none = readHandoff(undefined);
	expect(none).toEqual({ found: false, decisions: [], terms: [] });
	expect(() => replanPrompt({ doc: DOC, handoff: none })).not.toThrow();
	expect(replanPrompt({ doc: DOC, handoff: none })).toMatch(/no .*handoff/i);
});

// Scenario: proposed objectives and key results parse, numbered after the existing ones, each with a check
test("proposed key results parse and carry a runnable check", () => {
	const r = proposeRoadmap({ doc: DOC_APPROVED, objectives: NEW });
	const krs = parseKeyResults(r.doc);
	expect(krs.map((k) => k.id)).toEqual(["KR-1.1", "KR-1.2", "KR-2.1", "KR-3.1", "KR-3.2", "KR-4.1"]);
	expect(r.added.map((k) => k.id)).toEqual(["KR-3.1", "KR-3.2", "KR-4.1"]);
	for (const k of krs) expect(k.check.trim()).not.toBe("");
	expect(r.doc).toContain("### O3. Registry is trustworthy");
	expect(r.doc).toContain("### O4. Importer is gone");
	expect(r.doc.indexOf("### O4.")).toBeLessThan(r.doc.indexOf("## Approval"));
	// a key result without a check is refused, never written
	expect(() => proposeRoadmap({ doc: DOC, objectives: [{ title: "X", krs: [{ sentence: "s", check: " " }] }] })).toThrow();
});

// Scenario: the human, not /plan, approves the new key results
test("approval hash is left for the human", () => {
	const r = proposeRoadmap({ doc: DOC_APPROVED, objectives: NEW });
	expect(r.doc).toContain(APPROVED);
	expect(r.doc.match(/^Approved:.*$/gm)).toEqual([APPROVED]);
	expect(keyResultsHash(r.doc)).not.toBe(keyResultsHash(DOC_APPROVED));
	expect(r.doc.includes(keyResultsHash(r.doc))).toBe(false);
});

// Scenario: the first goal serves the first red new key result
test("drafts the first goal serving the first red key result", () => {
	const { added } = proposeRoadmap({ doc: DOC_APPROVED, objectives: NEW });
	const g = draftFirstGoal({ added, checkResults: { "KR-3.1": true, "KR-3.2": false, "KR-4.1": false } })!;
	expect(g.serves).toBe("KR-3.2");
	expect(g.done_check.commands).toContain("bun test ./beacon.test.ts");
	expect(g.outcome).toContain("Beacons are signed");
	expect(draftFirstGoal({ added, checkResults: { "KR-3.1": true, "KR-3.2": true, "KR-4.1": true } })).toBeUndefined();
});
