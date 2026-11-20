import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseServes, servedBy, unserved } from "./kr-served.ts";

const CLI = join(import.meta.dir, "kr-served.ts");
const dirs: string[] = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

test("@KR-3.5 a commit's Serves trailer counts", () => {
	expect(servedBy(["KR-1.1"], [{ sha: "a", serves: ["KR-1.1"] }])).toEqual([{ kr: "KR-1.1", shas: ["a"] }]);
});
test("@KR-3.5 serves from a note counts the same", () => {
	expect(servedBy(["KR-2.1"], [{ sha: "b", serves: ["KR-2.1"] }])[0].shas).toEqual(["b"]);
});
test("@KR-3.5 a key result with no commit is unproven", () => {
	const c = [{ sha: "a", serves: ["KR-1.1"] }];
	expect(unserved(["KR-1.1", "KR-9.9"], c)).toEqual(["KR-9.9"]);
});

function git(d: string, ...a: string[]) {
	const r = Bun.spawnSync(["git", "-c", "commit.gpgsign=false", "-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: d });
	return r.stdout.toString().trim();
}
test("@KR-3.5 CLI exits 1 while a KR is unproven, 0 once a verify note proves it", () => {
	const d = mkdtempSync(join(tmpdir(), "kr-served-"));
	dirs.push(d);
	git(d, "init", "-q");
	mkdirSync(join(d, "docs/explanation"), { recursive: true });
	writeFileSync(join(d, "docs/explanation/end-state-evolution.md"),
		"- **KR-1.1** one — check: `true`\n- **KR-2.2** two — check: `true`\n");
	git(d, "add", ".");
	git(d, "commit", "-q", "-m", "feat: x\n\nServes: KR-1.1\nCheck-Base: red (exit 1) @ abcdef1\nCheck-Head: green (exit 0)");
	const run = () => Bun.spawnSync(["bun", CLI], { cwd: d });
	const first = run();
	expect(first.exitCode).toBe(1);
	expect(first.stdout.toString()).toContain("KR-2.2 UNPROVEN");
	git(d, "notes", "--ref=verify", "add", "-m", "Serves: KR-2.2\nCheck-Base: red (exit 1) @ abcdef1\nCheck-Head: green (exit 0)", "HEAD");
	const second = run();
	expect(second.exitCode).toBe(0);
	expect(second.stdout.toString()).toContain("KR-2.2 served by");
});

test("@KR-3.5 review: strict parse counts only an exact Serves line", () => {
	expect(parseServes("Serves: KR-1.2  \n")).toEqual(["KR-1.2"]);
	expect(parseServes("Serves: none (was KR-1.2)")).toEqual([]);
	expect(parseServes("Serves: KR-1.1, KR-1.2")).toEqual([]);
});
test("@KR-3.5 review: evidence without Check lines does not serve", () => {
	const d = mkdtempSync(join(tmpdir(), "kr-served-"));
	dirs.push(d);
	git(d, "init", "-q");
	mkdirSync(join(d, "docs/explanation"), { recursive: true });
	writeFileSync(join(d, "docs/explanation/end-state-evolution.md"), "- **KR-1.1** one — check: `true`\n");
	git(d, "add", ".");
	git(d, "commit", "-q", "-m", "feat: x\n\nServes: KR-1.1");
	expect(Bun.spawnSync(["bun", CLI], { cwd: d }).exitCode).toBe(1);
});
test("@KR-3.5 review: a weak verdict note voids the commit's evidence", () => {
	const d = mkdtempSync(join(tmpdir(), "kr-served-"));
	dirs.push(d);
	git(d, "init", "-q");
	mkdirSync(join(d, "docs/explanation"), { recursive: true });
	writeFileSync(join(d, "docs/explanation/end-state-evolution.md"), "- **KR-1.1** one — check: `true`\n");
	git(d, "add", ".");
	git(d, "commit", "-q", "-m", "feat: x\n\nServes: KR-1.1\nCheck-Base: red (exit 1) @ abcdef1\nCheck-Head: green (exit 0)");
	expect(Bun.spawnSync(["bun", CLI], { cwd: d }).exitCode).toBe(0);
	git(d, "notes", "--ref=verify", "add", "-m", "verdict: WEAK", "HEAD");
	expect(Bun.spawnSync(["bun", CLI], { cwd: d }).exitCode).toBe(1);
});
function hopRepo(greenAtBase: boolean) {
	const d = mkdtempSync(join(tmpdir(), "kr-served-"));
	dirs.push(d);
	git(d, "init", "-q");
	mkdirSync(join(d, "docs/explanation"), { recursive: true });
	writeFileSync(join(d, "docs/explanation/end-state-evolution.md"), "- **KR-1.1** one — check: `test -f ok`\n");
	if (greenAtBase) writeFileSync(join(d, "ok"), "");
	else writeFileSync(join(d, "base"), "");
	git(d, "add", ".");
	git(d, "commit", "-q", "-m", "chore: base");
	const base = git(d, "rev-parse", "--short=7", "HEAD");
	writeFileSync(join(d, "ok"), "x");
	git(d, "add", ".");
	git(d, "commit", "-q", "-m", `feat: hop\n\nServes: KR-1.1\nRoad: motorway\nCheck: test -f ok\nCheck-Base: red (exit 1) @ ${base}\nCheck-Head: green (exit 0)\nGate: n/a\nLesson: l`);
	return d;
}
test("@KR-3.5 review: --replay passes a genuine red-to-green hop", () => {
	const d = hopRepo(false);
	const r = Bun.spawnSync(["bun", CLI, "--replay"], { cwd: d });
	expect(r.stdout.toString()).toContain("KR-1.1 replay ok");
	expect(r.exitCode).toBe(0);
});
test("@KR-3.5 review: --replay fails a hop whose check is green at base", () => {
	const d = hopRepo(true);
	const r = Bun.spawnSync(["bun", CLI, "--replay"], { cwd: d });
	expect(r.stdout.toString()).toContain("green-at-base");
	expect(r.exitCode).toBe(1);
});
test("@KR-3.5 review: --replay reports UNGATED when a store lacks the gate record", () => {
	const d = hopRepo(false);
	writeFileSync(join(d, "traj.jsonl"), "");
	mkdirSync(join(d, "store"));
	writeFileSync(join(d, "store/trajectories.jsonl"), "");
	const r = Bun.spawnSync(["bun", CLI, "--replay", "--store", join(d, "store")], { cwd: d });
	expect(r.stdout.toString()).toContain("UNGATED");
	expect(r.exitCode).toBe(1);
});
