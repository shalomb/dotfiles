import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { servedBy, unserved } from "./kr-served.ts";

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
	git(d, "commit", "-q", "-m", "feat: x\n\nServes: KR-1.1");
	const run = () => Bun.spawnSync(["bun", CLI], { cwd: d });
	const first = run();
	expect(first.exitCode).toBe(1);
	expect(first.stdout.toString()).toContain("KR-2.2 UNPROVEN");
	git(d, "notes", "--ref=verify", "add", "-m", "Serves: KR-2.2", "HEAD");
	const second = run();
	expect(second.exitCode).toBe(0);
	expect(second.stdout.toString()).toContain("KR-2.2 served by");
});
