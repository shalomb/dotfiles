// Run: bun test ~/.pi/agent/extensions/_lib/worktree.test.ts
import { afterEach, beforeEach, expect, test } from "bun:test";
import { execFileSync, execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { buildBrief, claimPrime, consumePrime, dirNameFor, findWorktree, parseWorktreeArgs, peekPrime, primeWorktree, setupWorktree, type Exec } from "./worktree";

const exec: Exec = (cmd, args, o) =>
	new Promise((res) => execFile(cmd, args, { cwd: o?.cwd }, (e: any, stdout, stderr) => res({ code: e ? (e.code ?? 1) : 0, stdout, stderr })));

let root: string;
const git = (...a: string[]) => execFileSync("git", ["-C", root, ...a], { encoding: "utf8" }).trim();
beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), "wt-")));
	execFileSync("git", ["init", "-q", "-b", "main", root]);
	git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "chore: init");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test("parseWorktreeArgs: flags, text, back", () => {
	expect(parseWorktreeArgs('--branch feat/x fix the "login page"')).toEqual({ back: false, branch: "feat/x", base: undefined, text: 'fix the login page' });
	expect(parseWorktreeArgs("--base v1.2 --branch a/b go")).toMatchObject({ base: "v1.2", branch: "a/b", text: "go" });
	expect(parseWorktreeArgs("back")).toMatchObject({ back: true });
	expect(parseWorktreeArgs("--branch")).toMatchObject({ error: expect.stringContaining("--branch") });
	expect(parseWorktreeArgs("just text")).toMatchObject({ target: "just", text: "text" });
	expect(parseWorktreeArgs("")).toMatchObject({ error: expect.any(String) });
});

test("dirNameFor replaces slashes", () => {
	expect(dirNameFor("feat/central-mode")).toBe("feat-central-mode");
});

test("setupWorktree: makes worktree under .worktrees, excludes it, returns facts", async () => {
	const r = await setupWorktree(exec, root, { branch: "feat/x" });
	expect(r.ok).toBe(true);
	if (!r.ok) return;
	expect(r.dir).toBe(join(root, ".worktrees", "feat-x"));
	expect(existsSync(r.dir)).toBe(true);
	expect(git("-C", r.dir, "branch", "--show-current")).toBe("feat/x");
	expect(readFileSync(join(root, ".git", "info", "exclude"), "utf8")).toContain(".worktrees/");
	expect(git("status", "--short")).toBe(""); // worktree dir not shown as untracked
	expect(r.base).toBe("HEAD");
});

test("setupWorktree: --base is honoured and dirty origin is reported in status", async () => {
	git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "chore: two");
	const first = git("rev-parse", "HEAD~1");
	writeFileSync(join(root, "notes.txt"), "x");
	const r = await setupWorktree(exec, root, { branch: "fix/y", base: first });
	expect(r.ok).toBe(true);
	if (!r.ok) return;
	expect(git("-C", r.dir, "rev-parse", "HEAD")).toBe(first);
	expect(r.status).toContain("notes.txt");
});

test("setupWorktree: not a git repo and git failure give ok:false with a message", async () => {
	const plain = realpathSync(mkdtempSync(join(tmpdir(), "plain-")));
	try {
		const a = await setupWorktree(exec, plain, { branch: "feat/x" });
		expect(a).toMatchObject({ ok: false, error: expect.stringContaining("git") });
	} finally { rmSync(plain, { recursive: true, force: true }); }
	await setupWorktree(exec, root, { branch: "feat/x" });
	const dup = await setupWorktree(exec, root, { branch: "feat/x" });
	expect(dup).toMatchObject({ ok: false });
});

test("buildBrief holds the contract fields", () => {
	const b = buildBrief({ origin: "/o", base: "HEAD", branch: "feat/x", parentSession: "/s/p.jsonl", status: " M a.ts", text: "do it" });
	for (const needle of ["/o", "HEAD", "feat/x", "/s/p.jsonl", "M a.ts", "do it", "baseline"]) expect(b).toContain(needle);
	expect(buildBrief({ origin: "/o", base: "HEAD", branch: "b", status: "", text: "t" })).toContain("clean");
});

test("parseWorktreeArgs: first word without --branch is a candidate worktree target", () => {
	expect(parseWorktreeArgs(".worktrees/iacre-console/")).toEqual({ back: false, target: ".worktrees/iacre-console/", text: "" });
	expect(parseWorktreeArgs("feat/x fix the bug")).toMatchObject({ target: "feat/x", text: "fix the bug" });
	expect(parseWorktreeArgs("--branch feat/x go").target).toBeUndefined();
});

test("findWorktree: matches by relative path (trailing slash), absolute path, dir name and branch", async () => {
	const r = await setupWorktree(exec, root, { branch: "feat/x" });
	if (!r.ok) throw new Error(r.error);
	for (const t of [".worktrees/feat-x/", ".worktrees/feat-x", r.dir, "feat-x", "feat/x"]) {
		const f = await findWorktree(exec, root, t);
		expect(f).toEqual({ ok: true, dir: r.dir, branch: "feat/x" });
	}
	// also from inside another worktree, relative to the common root
	expect(await findWorktree(exec, r.dir, ".worktrees/feat-x/")).toMatchObject({ ok: true, dir: r.dir });
	// can hop to an absolute path even when cwd is outside any git repo
	const nonGitDir = tmpdir();
	const fromOutside = await findWorktree(exec, nonGitDir, r.dir);
	expect(fromOutside).toEqual({ ok: true, dir: r.dir, branch: "feat/x" });

	// expands tilde (~/...) paths correctly
	const fakeHome = dirname(root);
	const oldHome = process.env.HOME;
	process.env.HOME = fakeHome;
	try {
		const tildePath = r.dir.replace(fakeHome, "~");
		const fromTilde = await findWorktree(exec, nonGitDir, tildePath);
		expect(fromTilde).toEqual({ ok: true, dir: r.dir, branch: "feat/x" });
	} finally {
		process.env.HOME = oldHome;
	}
});

test("findWorktree: unknown target lists the known worktrees", async () => {
	await setupWorktree(exec, root, { branch: "feat/x" });
	const f = await findWorktree(exec, root, "nope");
	expect(f.ok).toBe(false);
	if (!f.ok) expect(f.error).toContain("feat/x");
});

import { searchCandidates } from "./worktree";

test("parseWorktreeArgs: switch/find take free-text instructions", () => {
	expect(parseWorktreeArgs("switch the auth fix")).toMatchObject({ search: true, text: "the auth fix" });
	expect(parseWorktreeArgs("find login").search).toBe(true);
	expect(parseWorktreeArgs("find").error).toMatch(/usage/);
});

test("searchCandidates: ranks worktrees, branches and PRs; collapses by branch", async () => {
	const exec: any = async (cmd: string, a: string[]) => {
		if (cmd === "gh") return { code: 0, stderr: "", stdout: JSON.stringify([{ number: 7, title: "Fix login bug", headRefName: "fix/login" }]) };
		if (a[0] === "worktree") return { code: 0, stderr: "", stdout: "worktree /r\\nbranch refs/heads/main\\n\\nworktree /r/.worktrees/fix-login\\nbranch refs/heads/fix/login\\n".replace(/\\n/g, "\n") };
		return { code: 0, stderr: "", stdout: "main\nfix/login\nfeat/other\n" };
	};
	const r: any = await searchCandidates(exec, "/r", "login fix");
	expect(r).toHaveLength(1);
	expect(r[0]).toMatchObject({ kind: "worktree", dir: "/r/.worktrees/fix-login" });
	expect(await searchCandidates(exec, "/r", "zzz")).toEqual([]);
});

// ---- prime commit: the brief travels in an empty WIP commit and is consumed (reset) on entry ----
const commitCfg = ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"];

test("primeWorktree writes an empty wip(prime) commit carrying the brief; peekPrime reads it back", async () => {
	const r = await setupWorktree(exec, root, { branch: "feat/x" });
	if (!r.ok) throw new Error(r.error);
	const brief = buildBrief({ origin: root, base: "HEAD", branch: "feat/x", status: "", text: "do it" });
	const p = await primeWorktree(exec, r.dir, brief, commitCfg);
	expect(p).toMatchObject({ ok: true });
	expect(git("-C", r.dir, "log", "-1", "--format=%s")).toBe("wip(prime): feat/x");
	expect(git("-C", r.dir, "show", "--stat", "--format=", "HEAD")).toBe(""); // empty: no files tainted
	const peek = await peekPrime(exec, r.dir);
	expect(peek).toMatchObject({ sha: git("-C", r.dir, "rev-parse", "HEAD") });
	expect(peek?.brief).toContain("do it");
	expect(peek?.brief).not.toContain("Pi-Prime");
});

test("consumePrime resets the prime commit away, keeping the tree and index untouched", async () => {
	const r = await setupWorktree(exec, root, { branch: "feat/x" });
	if (!r.ok) throw new Error(r.error);
	const before = git("-C", r.dir, "rev-parse", "HEAD");
	await primeWorktree(exec, r.dir, "brief text", commitCfg);
	writeFileSync(join(r.dir, "wip.txt"), "keep me");
	const peek = (await peekPrime(exec, r.dir))!;
	expect(await consumePrime(exec, r.dir, peek.sha)).toEqual({ ok: true });
	expect(git("-C", r.dir, "rev-parse", "HEAD")).toBe(before);
	expect(readFileSync(join(r.dir, "wip.txt"), "utf8")).toBe("keep me");
	expect(await peekPrime(exec, r.dir)).toBeUndefined();
});

test("peekPrime ignores ordinary commits and a marked commit that is not empty; consumePrime refuses a moved HEAD", async () => {
	const r = await setupWorktree(exec, root, { branch: "feat/x" });
	if (!r.ok) throw new Error(r.error);
	expect(await peekPrime(exec, r.dir)).toBeUndefined();
	writeFileSync(join(r.dir, "f.txt"), "x");
	git("-C", r.dir, "add", "f.txt");
	git("-C", r.dir, ...commitCfg, "commit", "-q", "-m", "wip(prime): fake\n\nbody\n\nPi-Prime: v1");
	expect(await peekPrime(exec, r.dir)).toBeUndefined(); // real work: never reset
	git("-C", r.dir, "reset", "-q", "--hard", "HEAD~1");
	await primeWorktree(exec, r.dir, "b", commitCfg);
	const peek = (await peekPrime(exec, r.dir))!;
	git("-C", r.dir, ...commitCfg, "commit", "-q", "--allow-empty", "-m", "feat: later");
	expect(await consumePrime(exec, r.dir, peek.sha)).toMatchObject({ ok: false });
});

// ---- claim lock: one session at a time may read-and-consume a prime; locks shadow the worktree path under the XDG cache ----
let cache: string;
beforeEach(() => { cache = mkdtempSync(join(tmpdir(), "wt-cache-")); });
afterEach(() => rmSync(cache, { recursive: true, force: true }));

test("claimPrime: first claim wins, second is refused naming the holder; release frees it", () => {
	const dir = "/home/u/repo/.worktrees/feat-x";
	const a = claimPrime(dir, { cacheHome: cache, pid: process.pid });
	expect(a.ok).toBe(true);
	expect(existsSync(join(cache, "pi", "worktree-locks", "home/u/repo/.worktrees/feat-x.lock"))).toBe(true); // shadows the path
	const b = claimPrime(dir, { cacheHome: cache, pid: process.pid });
	expect(b).toMatchObject({ ok: false, holder: { pid: process.pid } });
	if (a.ok) a.release();
	expect(claimPrime(dir, { cacheHome: cache, pid: process.pid }).ok).toBe(true);
});

test("claimPrime: a dead holder or an expired claim is stale and taken over; a different worktree is independent", () => {
	const dir = "/r/.worktrees/a";
	const lock = join(cache, "pi", "worktree-locks", "r/.worktrees/a.lock");
	claimPrime(dir, { cacheHome: cache, pid: 999999999 }); // pid that cannot exist
	expect(claimPrime(dir, { cacheHome: cache, pid: process.pid }).ok).toBe(true);
	writeFileSync(lock, JSON.stringify({ pid: process.pid, at: 1000 }));
	expect(claimPrime(dir, { cacheHome: cache, pid: process.pid, now: 1000 + 11 * 60_000 }).ok).toBe(true); // live pid, but older than 10 min
	expect(claimPrime("/r/.worktrees/b", { cacheHome: cache, pid: process.pid }).ok).toBe(true);
});

test("claimPrime: release only removes its own claim", () => {
	const dir = "/r/.worktrees/c";
	const a = claimPrime(dir, { cacheHome: cache, pid: process.pid });
	const lock = join(cache, "pi", "worktree-locks", "r/.worktrees/c.lock");
	writeFileSync(lock, JSON.stringify({ pid: process.pid, at: Date.now(), token: "someone-else" }));
	if (a.ok) a.release();
	expect(existsSync(lock)).toBe(true);
});
