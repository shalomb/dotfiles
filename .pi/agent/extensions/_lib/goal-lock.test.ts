import { describe, expect, test } from "bun:test";
import { checkTier, lockPlan, shorten, unitOnly } from "./goal-lock.ts";

const long = (n: string) => `bun test ./.pi/agent/extensions/_lib/${n.repeat(40)}.test.ts --timeout 120000 -t "some scenario name"`;

describe("shorten", () => {
	test("short commands are unchanged", () => expect(shorten("make test-fast")).toBe("make test-fast"));
	test("long commands fit 80 chars and keep both ends", () => {
		const s = shorten(long("a"));
		expect(s.length).toBeLessThanOrEqual(80);
		expect(s.startsWith("bun test ")).toBe(true);
		expect(s.endsWith('name"')).toBe(true);
		expect(s).toContain("…");
	});
	test("newlines collapse so a label stays one line", () => expect(shorten("a\n  b")).toBe("a b"));
});

describe("lockPlan: confirm when unambiguous", () => {
	test("one command is the default", () => {
		expect(lockPlan({ commands: ["make test"], outcomeChecks: [] })).toEqual({ mode: "confirm", default: "make test", label: "make test" });
	});
	test("exactly one agent suggestion among several commands is the default", () => {
		const p = lockPlan({ commands: ["a", "b", "c"], outcomeChecks: ["b"] });
		expect(p).toMatchObject({ mode: "confirm", default: "b" });
	});
	test("a suggestion that is not one of the commands is ignored", () => {
		expect(lockPlan({ commands: ["a", "b"], outcomeChecks: ["zzz"] }).mode).toBe("pick");
	});
	test("the confirm label is shortened but the default is verbatim", () => {
		const p = lockPlan({ commands: [long("x")], outcomeChecks: [long("x")] });
		expect(p.mode).toBe("confirm");
		if (p.mode !== "confirm") return;
		expect(p.default).toBe(long("x"));
		expect(p.label.length).toBeLessThanOrEqual(80);
	});
});

describe("lockPlan: pick only when ambiguous", () => {
	test("several commands and no suggestion offer at most 3 choices", () => {
		const p = lockPlan({ commands: ["a", "b", "c", "d", "e"], outcomeChecks: [] });
		expect(p.mode).toBe("pick");
		if (p.mode !== "pick") return;
		expect(p.options.length).toBeLessThanOrEqual(3);
	});
	test("several suggestions are the choices, in order", () => {
		const p = lockPlan({ commands: ["a", "b", "c", "d"], outcomeChecks: ["d", "b"] });
		expect(p).toMatchObject({ mode: "pick", options: [{ command: "d" }, { command: "b" }] });
	});
	test("test-runner commands rank ahead of probes", () => {
		const p = lockPlan({ commands: ["rg -q x f", "test -f y", "bun test ./a.test.ts", "make test-fast"], outcomeChecks: [] });
		if (p.mode !== "pick") throw new Error("expected pick");
		expect(p.options.map((o) => o.command).slice(0, 2)).toEqual(["bun test ./a.test.ts", "make test-fast"]);
	});
	test("labels are ≤80 chars, unique, and map back to the verbatim command", () => {
		const cmds = [long("a") + " 1", long("a") + " 2", long("a") + " 3"];
		const p = lockPlan({ commands: cmds, outcomeChecks: [] });
		if (p.mode !== "pick") throw new Error("expected pick");
		const labels = p.options.map((o) => o.label);
		expect(new Set(labels).size).toBe(labels.length);
		for (const o of p.options) {
			expect(o.label.length).toBeLessThanOrEqual(80);
			expect(cmds).toContain(o.command);
		}
	});
});

describe("above the unit tier @KR-1.2", () => {
	test("test-runner invocations are unit; probes and integration/e2e are above @KR-1.2", () => {
		for (const c of ["bun test ./a.test.ts", "npm test", "npm run test", "pytest -q", "uv run pytest x", "go test ./...", "cargo test", "jest", "vitest run", "make test-unit", "make test-fast"])
			expect(checkTier(c)).toBe("unit");
		for (const c of ["mygit status --porcelain", "test -x bin/x && bin/x --help", "make test-integration", "./e2e/run.sh", "test -f export.csv"])
			expect(checkTier(c)).toBe("above");
	});
	test("unitOnly is true only when every command is unit @KR-1.2", () => {
		expect(unitOnly(["bun test", "cargo test"])).toBe(true);
		expect(unitOnly(["bun test", "test -f out.csv"])).toBe(false);
		expect(unitOnly([])).toBe(false);
	});
	test("the plan carries a warning only when unit-only @KR-1.2", () => {
		expect(lockPlan({ commands: ["bun test"] }).warning).toContain("none observes the outcome from outside");
		expect(lockPlan({ commands: ["bun test", "pytest"] }).warning).toBeDefined();
		expect(lockPlan({ commands: ["bun test", "test -f x"] }).warning).toBeUndefined();
	});
});

describe("lockPlan: labels", () => {
	// Scenario: goal lock labels are unique
	test("goal lock labels are unique", () => {
		const commands = ["a (3)", "a", "a"];
		const p = lockPlan({ commands, outcomeChecks: [] });
		expect(p.mode).toBe("pick");
		if (p.mode !== "pick") return;
		const labels = p.options.map((o) => o.label);
		expect(new Set(labels).size).toBe(labels.length);
		// the picked index maps back to the candidate at that index
		expect(p.options.map((o) => o.command)).toEqual(commands);
	});
	test("long commands that differ only in the middle get distinct labels commands that differ only in the middle", () => {
		const mk = (m: string) => `bun test ${m.repeat(60)} --timeout 1`;
		const p = lockPlan({ commands: [mk("a"), mk("b"), mk("c")], outcomeChecks: [] });
		if (p.mode !== "pick") throw new Error("expected pick");
		expect(new Set(p.options.map((o) => o.label)).size).toBe(3);
		expect(p.options.map((o) => o.command)).toEqual([mk("a"), mk("b"), mk("c")]);
	});
});
