import { afterAll, describe, expect, test } from "bun:test";
import { classifyRoad, gateCoverage, parseHopCommit, replayHop, runCheckAt, ungated } from "./replay";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { VERIFY_SCHEDULE } from "./drive-guidance";
import type { GateInput } from "./drive-gate";

const CHECK = "bun test ./.pi/agent/extensions/_lib/kr.test.ts";
const trailers = (over: Record<string, string | undefined> = {}) => {
	const t: Record<string, string | undefined> = {
		Serves: "KR-3.3",
		Road: "motorway",
		Check: CHECK,
		"Check-Base": "red (exit 1) @ 29402b2",
		"Check-Head": "green (exit 0)",
		Gate: "n/a",
		Lesson: "replay beats narration",
		...over,
	};
	return Object.entries(t)
		.filter(([, v]) => v !== undefined)
		.map(([k, v]) => `${k}: ${v}`)
		.join("\n");
};
const msg = (over: Record<string, string | undefined> = {}) => `feat(pi): a hop\n\n${trailers(over)}\n`;

const hop = (over: Record<string, unknown> = {}) => ({
	sha: "abc1234",
	serves: "KR-3.3",
	road: "motorway" as "motorway" | "city",
	check: CHECK,
	baseSha: "29402b2",
	baseExit: 1,
	headGreen: true,
	gate: "n/a",
	lesson: "replay beats narration",
	...over,
});
const run = (over: Record<string, unknown> = {}) => ({ exitAtBase: 1, exitAtHead: 0, linesChanged: 40, touchedPaths: ["a.ts"], ...over });

describe("KR-3.3 parsing a Serves commit into a hop record", () => {
	// Scenario: a commit with the full trailer block is a hop record
	test("@KR-3.3 parses every trailer of a complete commit", () => {
		expect(parseHopCommit("abc1234", msg())).toEqual(hop());
	});

	// Scenario: a commit with prose and a duplicate Lesson above the trailer block uses the bottom trailers
	test("@KR-3.3 uses the trailer block at the bottom when prose repeats a Lesson line", () => {
		const m = `feat(pi): x\n\nLesson: prose one\n\n${trailers({ Lesson: "the real one" })}\n`;
		expect(parseHopCommit("abc1234", m)?.lesson).toBe("the real one");
	});

	// Scenario: a city hop with a passing gate parses
	test("@KR-3.3 parses a city hop with its gate", () => {
		const h = parseHopCommit("abc1234", msg({ Road: "city", Gate: "drive_gate pass" }));
		expect(h?.road).toBe("city");
		expect(h?.gate).toBe("drive_gate pass");
	});

	// Scenario: a commit missing a required trailer is not a hop record
	test("@KR-3.3 rejects a commit missing a required trailer", () => {
		for (const k of ["Serves", "Road", "Check", "Check-Base", "Check-Head", "Gate", "Lesson"]) {
			expect(parseHopCommit("abc1234", msg({ [k]: undefined }))).toBeNull();
		}
	});

	// Scenario: a commit with a malformed trailer is not a hop record
	test("@KR-3.3 rejects malformed Road, Check-Base and Check-Head trailers", () => {
		expect(parseHopCommit("abc1234", msg({ Road: "highway" }))).toBeNull();
		expect(parseHopCommit("abc1234", msg({ "Check-Base": "red" }))).toBeNull();
		expect(parseHopCommit("abc1234", msg({ "Check-Head": "red (exit 1)" }))).toBeNull();
	});

	// Scenario: a commit with no trailers is not a hop record
	test("@KR-3.3 rejects a plain commit", () => {
		expect(parseHopCommit("abc1234", "fix: nothing\n\njust prose\n")).toBeNull();
	});
});

describe("KR-3.3 road class is recomputed from the diff", () => {
	// Scenario: a small diff that leaves the check and end-state doc alone is a motorway
	test("@KR-3.3 small diff, untouched check and doc is motorway", () => {
		expect(classifyRoad({ linesChanged: 150, touchedPaths: ["a.ts"], check: CHECK })).toBe("motorway");
		expect(classifyRoad({ linesChanged: 1, touchedPaths: [], check: CHECK })).toBe("motorway");
	});

	// Scenario: a diff over 150 lines is a city road
	test("@KR-3.3 more than 150 lines is city", () => {
		expect(classifyRoad({ linesChanged: 151, touchedPaths: ["a.ts"], check: CHECK })).toBe("city");
	});

	// Scenario: touching the check's test file makes it a city road
	test("@KR-3.3 touching the test file named in the check is city", () => {
		const p = ".pi/agent/extensions/_lib/kr.test.ts";
		expect(classifyRoad({ linesChanged: 5, touchedPaths: [p], check: CHECK })).toBe("city");
		expect(classifyRoad({ linesChanged: 5, touchedPaths: [".pi/agent/extensions/_lib/other.test.ts"], check: CHECK })).toBe("motorway");
	});

	// Scenario: touching the end-state doc makes it a city road
	test("@KR-3.3 touching the end-state doc is city", () => {
		expect(classifyRoad({ linesChanged: 5, touchedPaths: ["docs/explanation/end-state-evolution.md"], check: CHECK })).toBe("city");
	});
});

describe("KR-3.3 replaying a hop proves arrival", () => {
	// Scenario: red at base and green at head on a true motorway passes
	test("@KR-3.3 red at base, green at head, honest motorway passes", async () => {
		expect(await replayHop(hop(), run())).toEqual({ ok: true });
	});

	// Scenario: a city hop with a passing gate passes
	test("@KR-3.3 city hop with drive_gate pass passes", async () => {
		const r = await replayHop(hop({ road: "city", gate: "drive_gate pass" }), run({ linesChanged: 400 }));
		expect(r).toEqual({ ok: true });
	});

	// Scenario: a check already green at base fails replay
	test("@KR-3.3 green at base fails", async () => {
		expect(await replayHop(hop(), run({ exitAtBase: 0 }))).toEqual({ ok: false, reason: "green-at-base" });
	});

	// Scenario: a check blocked at base by a missing tool fails replay
	test("@KR-3.3 exit 126 or 127 at base fails as blocked", async () => {
		expect(await replayHop(hop(), run({ exitAtBase: 127 }))).toEqual({ ok: false, reason: "blocked-at-base" });
		expect(await replayHop(hop(), run({ exitAtBase: 126 }))).toEqual({ ok: false, reason: "blocked-at-base" });
	});

	// Scenario: a check still red at head fails replay
	test("@KR-3.3 red at head fails", async () => {
		expect(await replayHop(hop(), run({ exitAtHead: 1 }))).toEqual({ ok: false, reason: "red-at-head" });
	});

	// Scenario: a motorway claim over a city-sized diff is rejected
	test("@KR-3.3 false motorway claim fails with road-mismatch", async () => {
		expect(await replayHop(hop(), run({ linesChanged: 151 }))).toEqual({ ok: false, reason: "road-mismatch" });
		expect(await replayHop(hop(), run({ touchedPaths: ["docs/explanation/end-state-evolution.md"] }))).toEqual({ ok: false, reason: "road-mismatch" });
	});

	// Scenario: a city claim without a passing gate is rejected
	test("@KR-3.3 city claim without drive_gate pass fails with missing-gate", async () => {
		expect(await replayHop(hop({ road: "city", gate: "n/a" }), run({ linesChanged: 400 }))).toEqual({ ok: false, reason: "missing-gate" });
	});
});

describe("road audit: base..head is checked after the commit", () => {
	const chg = (path: string, added: string[], removed: string[]): GateInput["changed"][number] => ({ path, status: "M", added, removed });
	const motorway = { ...hop(), road: "motorway" as const, gate: "n/a" };
	const run = (changed: GateInput["changed"]) => ({ exitAtBase: 1, exitAtHead: 0, linesChanged: 10, touchedPaths: changed.map((c) => c.path), changed });

	test("motorway with weakened assertions is rejected as g3-weakening", async () => {
		const v = await replayHop(motorway, run([chg("a.ts", [], []), chg("b.test.ts", ["expect(1)"], ["expect(1)", "expect(2)"])]));
		expect(v).toEqual({ ok: false, reason: "g3-weakening" });
	});
	test("a city hop that weakened assertions is also rejected", async () => {
		const v = await replayHop({ ...motorway, road: "city", gate: "drive_gate pass" }, run([chg("b.test.ts", [], ["expect(1)"])]));
		expect(v).toEqual({ ok: false, reason: "g3-weakening" });
	});
	test("a Builder diff touching a Steward path is rejected", async () => {
		const v = await replayHop({ ...motorway, road: "city", gate: "drive_gate pass" }, run([chg("x/y.acceptance.test.ts", ["a"], [])]));
		expect(v).toEqual({ ok: false, reason: "steward-path-touched" });
	});
	test("an honest small diff with no weakening still passes", async () => {
		expect(await replayHop(motorway, run([chg("a.ts", ["x"], [])]))).toEqual({ ok: true });
	});
	test("without a changed list the audit falls back to the old rules", async () => {
		expect(await replayHop(motorway, { exitAtBase: 1, exitAtHead: 0, linesChanged: 5, touchedPaths: ["a.ts"] })).toEqual({ ok: true });
	});
});

describe("gate coverage", () => {
	const gl = (...r: object[]) => r.map((x) => JSON.stringify({ event: "drive_gate", ...x })).join("\n");
	const hop = { sha: "c1937f6aaa", serves: "KR-3.6" };
	test("@KR-3.6 gated hop", () => {
		const r = gateCoverage([hop], gl({ head: "c1937f6aaa", verdict: "pass" }));
		expect(r[0].gated).toBe(true);
		expect(r[0].verdict).toBe("pass");
	});
	test("@KR-3.6 hop with no record is ungated", () => {
		const r = gateCoverage([hop], gl({ head: "deadbee", verdict: "pass" }));
		expect(ungated(r).map((h) => h.sha)).toEqual([hop.sha]);
	});
	test("@KR-3.6 rejected-only record does not count", () => {
		expect(gateCoverage([hop], gl({ head: "c1937f6aaa", verdict: "reject" }))[0].gated).toBe(false);
	});
	test("@KR-3.6 short-sha prefix match", () => {
		expect(gateCoverage([hop], gl({ head: "c1937f6", verdict: "warn" }))[0].gated).toBe(true);
	});
	test("@KR-3.6 malformed lines ignored", () => {
		const log = `\nnot json\n{"event":"other","head":"c1937f6","verdict":"pass"}\n${gl({ head: "c1937f6", verdict: "pass" })}`;
		expect(gateCoverage([hop], log)[0].gated).toBe(true);
		expect(gateCoverage([hop], "garbage\n\n")[0].gated).toBe(false);
	});
	test("@KR-3.6 VERIFY_SCHEDULE covers commit, warn, arrival and stop", () => {
		const w = VERIFY_SCHEDULE.map((s) => s.when).join("|");
		for (const k of ["commit", "warn", "arrival", "stop"]) expect(w).toContain(k);
		expect(VERIFY_SCHEDULE.length).toBe(4);
	});
});

describe("runCheckAt @KR-3.4", () => {
	const repo = mkdtempSync(join(tmpdir(), "kr34-repo-"));
	const git = (...a: string[]) =>
		execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a], { cwd: repo, encoding: "utf8" }).trim();
	git("init", "-q");
	writeFileSync(join(repo, "a"), "1");
	git("add", "a");
	git("commit", "-qm", "one");
	writeFileSync(join(repo, "a"), "2");
	git("commit", "-qam", "two");
	const sha = git("rev-parse", "HEAD~1");
	afterAll(() => rmSync(repo, { recursive: true, force: true }));

	test("own TMPDIR per run: litter cannot leak, all dirs cleaned", async () => {
		const check = 'test ! -e "$TMPDIR/litter" && touch "$TMPDIR/litter"';
		const a = await runCheckAt(repo, sha, check);
		const b = await runCheckAt(repo, sha, check);
		expect(a.exit).toBe(0);
		expect(b.exit).toBe(0);
		expect(a.tmpdir).not.toBe(b.tmpdir);
		expect(existsSync(a.tmpdir)).toBe(false);
		expect(existsSync(b.tmpdir)).toBe(false);
		const wt = git("worktree", "list").split("\n");
		expect(wt.length).toBe(1);
	});

	test("own TMPDIR run: timeout returns 124", async () => {
		const r = await runCheckAt(repo, sha, "sleep 5", { timeoutMs: 200 });
		expect(r.exit).toBe(124);
		expect(existsSync(r.tmpdir)).toBe(false);
	});
});

describe("review fixes", () => {
	const hop = { sha: "c1937f6aaa0000", serves: "KR-3.6" };
	const log = (head: string, verdict: string) => JSON.stringify({ event: "drive_gate", head, verdict });
	test("@KR-3.6 gate coverage: a short head 'a' does not cover (review)", () => {
		expect(gateCoverage([{ sha: "abcdef123456", serves: "x" }], log("a", "pass"))[0].gated).toBe(false);
	});
	test("@KR-3.6 gate coverage: verdict error or pending does not count (review)", () => {
		expect(gateCoverage([hop], log("c1937f6", "error"))[0].gated).toBe(false);
		expect(gateCoverage([hop], log("c1937f6", "pending"))[0].gated).toBe(false);
	});
	test("@KR-3.6 gate coverage: a record head longer than the hop sha does not cover (review)", () => {
		expect(gateCoverage([{ sha: "c1937f6", serves: "x" }], log("c1937f6aaa0000", "pass"))[0].gated).toBe(false);
	});
	test("@KR-3.4 own TMPDIR: a bad base sha is blocked-at-base (review)", async () => {
		const r = await runCheckAt(process.cwd(), "0000000deadbeef", "true");
		expect(r.exit).toBeGreaterThanOrEqual(128);
		const v = await replayHop(
			{ sha: "x", serves: "KR-3.4", road: "motorway", check: "true", baseSha: "0000000", baseExit: 1, headGreen: true, gate: "n/a", lesson: "l" },
			{ exitAtBase: r.exit, exitAtHead: 0, linesChanged: 1, touchedPaths: [] },
		);
		expect(v).toEqual({ ok: false, reason: "blocked-at-base" });
	});
});
