/**
 * Pure + git logic for /worktree (spec: .pi/docs/specs/worktree-cwd/spec.md). Tested in worktree.test.ts.
 * Slice 1 (hop core): --branch and --base flags, worktree under <common root>/.worktrees, shared exclude, brief.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { splitArgs } from "./args";

export type Exec = (cmd: string, args: string[], opts?: { cwd?: string }) => Promise<{ code: number; stdout: string; stderr: string }>;

/** `target` = first word when no --branch: the command resolves it as an existing worktree; `text` is then the rest. */
export interface Parsed { back: boolean; search?: boolean; target?: string; branch?: string; base?: string; text: string; error?: string }

export function parseWorktreeArgs(raw: string): Parsed {
	const t = splitArgs(raw);
	const out: Parsed = { back: false, text: "" };
	if (t.length === 1 && t[0] === "back") return { ...out, back: true };
	if (t[0] === "switch" || t[0] === "find") {
		const q = t.slice(1).join(" ");
		return q ? { ...out, search: true, text: q } : { ...out, error: `usage: /worktree ${t[0]} <instructions describing the worktree, branch or PR>` };
	}
	const words: string[] = [];
	for (let i = 0; i < t.length; i++) {
		if (t[i] === "--branch" || t[i] === "--base") {
			const v = t[i + 1];
			if (!v || v.startsWith("--")) return { ...out, error: `${t[i]} needs a value` };
			if (t[i] === "--branch") out.branch = v; else out.base = v;
			i++;
		} else words.push(t[i]);
	}
	if (!out.branch && words.length) { out.target = words[0]; out.text = words.slice(1).join(" "); return out; }
	out.text = words.join(" ");
	if (!out.branch) out.error = "usage: /worktree --branch <type/name> [--base <ref>] <instructions>  |  /worktree <existing path|dir|branch> [instructions]  |  /worktree back  (--branch is required until naming defaults exist)";
	return out;
}

export const dirNameFor = (branch: string) => branch.replace(/\//g, "-");

export type SetupResult =
	| { ok: true; dir: string; base: string; branch: string; status: string; commonRoot: string }
	| { ok: false; error: string };

export async function setupWorktree(exec: Exec, cwd: string, o: { branch: string; base?: string }): Promise<SetupResult> {
	const git = (args: string[]) => exec("git", args, { cwd });
	const common = await git(["rev-parse", "--path-format=absolute", "--git-common-dir"]);
	if (common.code !== 0) return { ok: false, error: `not a git repository (git: ${common.stderr.trim()})` };
	const commonDir = common.stdout.trim();
	const commonRoot = dirname(commonDir);

	// Never create a worktree in .worktrees/ before it is ignored (using-git-worktrees, Step 1).
	const ignored = await exec("git", ["check-ignore", "-q", ".worktrees/x"], { cwd: commonRoot });
	if (ignored.code !== 0) {
		mkdirSync(join(commonDir, "info"), { recursive: true });
		const f = join(commonDir, "info", "exclude");
		const cur = existsSync(f) ? readFileSync(f, "utf8") : "";
		appendFileSync(f, `${cur && !cur.endsWith("\n") ? "\n" : ""}.worktrees/\n`);
	}

	const status = (await git(["status", "--short"])).stdout.trimEnd();
	const base = o.base ?? "HEAD";
	const dir = join(commonRoot, ".worktrees", dirNameFor(o.branch));
	mkdirSync(join(commonRoot, ".worktrees"), { recursive: true });
	const add = await exec("git", ["worktree", "add", dir, "-b", o.branch, base], { cwd: commonRoot });
	if (add.code !== 0) return { ok: false, error: `git worktree add failed: ${add.stderr.trim()}` };
	return { ok: true, dir, base, branch: o.branch, status, commonRoot };
}

export function buildBrief(f: { origin: string; base: string; branch: string; parentSession?: string; status: string; text: string }): string {
	return [
		`You are now in a new git worktree. Work only here.`,
		``,
		`Origin checkout: ${f.origin}`,
		`Base: ${f.base}`,
		`Branch: ${f.branch}`,
		`Parent session: ${f.parentSession ?? "(none)"}`,
		`Origin working tree at hop time: ${f.status ? "NOT clean; these edits are not in this worktree:\n" + f.status : "clean"}`,
		``,
		`First, install what the project needs and run its fast checks (the baseline). Report the result, then do the task.`,
		``,
		`Task: ${f.text || "(none given)"}`,
	].join("\n");
}

export type FindResult = { ok: true; dir: string; branch: string } | { ok: false; error: string };

function expandHome(p: string): string {
	if (p === "~") return process.env.HOME ?? "~";
	if (p.startsWith("~/")) return resolve(process.env.HOME ?? "~", p.slice(2));
	return p;
}

/** Resolve an existing worktree by path (relative to cwd or common root), dir name, or branch. */
export async function findWorktree(exec: Exec, cwd: string, target: string): Promise<FindResult> {
	const rawTarget = expandHome(target);
	let contextDir = cwd;
	let common = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: contextDir });
	if (common.code !== 0) {
		// If cwd is not a git repo, check if target itself resolves to a git worktree or repo
		const candidateDir = resolve(cwd, rawTarget.replace(/\/+$/, ""));
		const targetCommon = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: candidateDir }).catch(() => undefined);
		if (targetCommon && targetCommon.code === 0) {
			contextDir = candidateDir;
			common = targetCommon;
		} else {
			return { ok: false, error: `not a git repository (git: ${common.stderr.trim()})` };
		}
	}
	const commonRoot = dirname(common.stdout.trim());
	const list = await exec("git", ["worktree", "list", "--porcelain"], { cwd: contextDir });
	const wts: { dir: string; branch: string }[] = [];
	for (const block of list.stdout.split(/\n\n+/)) {
		const dir = /^worktree (.+)$/m.exec(block)?.[1];
		if (!dir) continue;
		wts.push({ dir, branch: /^branch refs\/heads\/(.+)$/m.exec(block)?.[1] ?? "(detached)" });
	}
	const t = rawTarget.replace(/\/+$/, "");
	const paths = new Set([resolve(cwd, t), resolve(commonRoot, t), resolve(commonRoot, ".worktrees", t)]);
	const hit = wts.find((w) => paths.has(w.dir)) ?? wts.find((w) => w.branch === t || basename(w.dir) === t);
	if (hit) return { ok: true, ...hit };
	return { ok: false, error: `no worktree matches "${target}". Known:\n${wts.map((w) => `  ${w.dir} [${w.branch}]`).join("\n")}` };
}

export interface Candidate { kind: "worktree" | "branch" | "pr"; label: string; branch: string; dir?: string }

const tokens = (q: string) => [...new Set(q.toLowerCase().split(/[^a-z0-9#]+/).filter((w) => w.length > 1))];

/** Worktrees, local branches and open PRs (via gh, optional) matching the free-text query; best-scoring tier only. */
export async function searchCandidates(exec: Exec, cwd: string, query: string): Promise<Candidate[] | { error: string }> {
	const list = await exec("git", ["worktree", "list", "--porcelain"], { cwd });
	if (list.code !== 0) return { error: `not a git repository (git: ${list.stderr.trim()})` };
	const all: Candidate[] = [];
	const byBranch = new Map<string, string>();
	for (const block of list.stdout.split(/\n\n+/)) {
		const dir = /^worktree (.+)$/m.exec(block)?.[1];
		if (!dir) continue;
		const branch = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1] ?? "(detached)";
		byBranch.set(branch, dir);
		all.push({ kind: "worktree", label: `worktree ${dir} [${branch}]`, branch, dir });
	}
	const br = await exec("git", ["for-each-ref", "--format=%(refname:short)", "refs/heads"], { cwd });
	for (const b of br.stdout.split("\n").filter(Boolean)) if (!byBranch.has(b)) all.push({ kind: "branch", label: `branch ${b} (no worktree)`, branch: b });
	const pr = await exec("gh", ["pr", "list", "--state", "open", "--limit", "100", "--json", "number,title,headRefName"], { cwd }).catch(() => undefined);
	if (pr && pr.code === 0) {
		try {
			for (const x of JSON.parse(pr.stdout) as { number: number; title: string; headRefName: string }[]) {
				const dir = byBranch.get(x.headRefName);
				all.push({ kind: "pr", label: `PR #${x.number} ${x.title} [${x.headRefName}]${dir ? "" : " (no worktree)"}`, branch: x.headRefName, dir });
			}
		} catch { /* ignore malformed gh output */ }
	}
	const ts = tokens(query);
	const scored = all.map((c) => ({ c, n: ts.filter((w) => `${c.label} ${c.dir ?? ""}`.toLowerCase().includes(w)).length })).filter((x) => x.n > 0);
	const best = Math.max(0, ...scored.map((x) => x.n));
	const top = scored.filter((x) => x.n === best).map((x) => x.c);
	// One worktree per branch: collapse PR/branch/worktree entries that point at the same branch, preferring the worktree entry.
	const seen = new Map<string, Candidate>();
	for (const c of top) { const k = c.branch; if (!seen.has(k) || (c.kind === "worktree" && seen.get(k)!.kind !== "worktree")) seen.set(k, c); }
	return [...seen.values()].slice(0, 15);
}

/** Add a worktree for an existing local (or origin) branch that has none. */
export async function addWorktreeForBranch(exec: Exec, cwd: string, branch: string): Promise<SetupResult> {
	const common = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd });
	if (common.code !== 0) return { ok: false, error: `not a git repository (git: ${common.stderr.trim()})` };
	const commonDir = common.stdout.trim();
	const commonRoot = dirname(commonDir);
	const status = (await exec("git", ["status", "--short"], { cwd })).stdout.trimEnd();
	const dir = join(commonRoot, ".worktrees", dirNameFor(branch));
	mkdirSync(join(commonRoot, ".worktrees"), { recursive: true });
	let add = await exec("git", ["worktree", "add", dir, branch], { cwd: commonRoot });
	if (add.code !== 0) add = await exec("git", ["worktree", "add", dir, "-b", branch, `origin/${branch}`], { cwd: commonRoot });
	if (add.code !== 0) return { ok: false, error: `git worktree add failed: ${add.stderr.trim()}` };
	return { ok: true, dir, base: "(existing branch)", branch, status, commonRoot };
}

// ---- prime commit -------------------------------------------------------------------------
// The brief travels in an EMPTY `wip(prime): <branch>` commit (no files touched). The first session
// to enter the worktree reads it, then resets it away (`reset --soft HEAD~1`), so history stays clean.
const PRIME_TRAILER = "Pi-Prime: v1";
const PRIME_RE = /\n*Pi-Prime: v1\s*$/;

/** Commit the brief as an empty WIP commit. `gitCfg` = extra leading `git` args (tests pass identity). */
export async function primeWorktree(exec: Exec, dir: string, brief: string, gitCfg: string[] = []): Promise<{ ok: true; sha: string } | { ok: false; error: string }> {
	const branch = (await exec("git", ["branch", "--show-current"], { cwd: dir })).stdout.trim() || "detached";
	const c = await exec("git", [...gitCfg, "commit", "--allow-empty", "-q", "-m", `wip(prime): ${branch}`, "-m", `${brief.trim()}\n\n${PRIME_TRAILER}`], { cwd: dir });
	if (c.code !== 0) return { ok: false, error: `prime commit failed: ${(c.stderr || c.stdout).trim()}` };
	return { ok: true, sha: (await exec("git", ["rev-parse", "HEAD"], { cwd: dir })).stdout.trim() };
}

/** The brief held by HEAD when HEAD is an empty, marked prime commit; otherwise undefined. */
export async function peekPrime(exec: Exec, dir: string): Promise<{ sha: string; brief: string } | undefined> {
	const log = await exec("git", ["log", "-1", "--format=%H%x00%B"], { cwd: dir });
	if (log.code !== 0) return undefined;
	const [sha, body = ""] = log.stdout.split("\0");
	if (!PRIME_RE.test(body)) return undefined;
	const files = await exec("git", ["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", "HEAD"], { cwd: dir });
	if (files.code !== 0 || files.stdout.trim()) return undefined; // carries real work: never reset
	const brief = body.replace(PRIME_RE, "").replace(/^[^\n]*\n+/, "").trim();
	return { sha: sha.trim(), brief };
}

/** Reset the prime commit away. Refuses unless HEAD is still exactly that commit. Tree and index are kept. */
export async function consumePrime(exec: Exec, dir: string, sha: string): Promise<{ ok: true } | { ok: false; error: string }> {
	const head = (await exec("git", ["rev-parse", "HEAD"], { cwd: dir })).stdout.trim();
	if (head !== sha) return { ok: false, error: `HEAD moved (${head.slice(0, 7)} != ${sha.slice(0, 7)}); prime commit left in place` };
	const r = await exec("git", ["reset", "--soft", "HEAD~1"], { cwd: dir });
	return r.code === 0 ? { ok: true } : { ok: false, error: `reset failed: ${r.stderr.trim()}` };
}

// ---- claim lock ---------------------------------------------------------------------------
// Only one session may read-and-consume a prime. The claim is a file in a shadow of the worktree's
// absolute path under $XDG_CACHE_HOME/pi/worktree-locks (nothing in the repo or .git). Stale after 10 min or a dead pid.
export interface Claim { pid: number; at: number; token?: string }
const CLAIM_TTL_MS = 10 * 60_000;

function pidAlive(pid: number): boolean {
	try { process.kill(pid, 0); return true; } catch (e: any) { return e?.code === "EPERM"; }
}

export function claimPrime(dir: string, o: { cacheHome?: string; pid?: number; now?: number } = {}): { ok: true; release: () => void } | { ok: false; holder: Claim } {
	const cacheHome = o.cacheHome ?? process.env.XDG_CACHE_HOME ?? join(process.env.HOME ?? "~", ".cache");
	const pid = o.pid ?? process.pid;
	const now = o.now ?? Date.now();
	const file = join(cacheHome, "pi", "worktree-locks", `${dir.replace(/^\/+/, "")}.lock`);
	mkdirSync(dirname(file), { recursive: true });
	const token = `${pid}-${now}-${Math.random().toString(36).slice(2)}`;
	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			writeFileSync(file, JSON.stringify({ pid, at: now, token } satisfies Claim), { flag: "wx" });
			return { ok: true, release: () => { try { if ((JSON.parse(readFileSync(file, "utf8")) as Claim).token === token) rmSync(file); } catch { /* already gone */ } } };
		} catch (e: any) {
			if (e?.code !== "EEXIST") throw e;
		}
		let holder: Claim;
		try { holder = JSON.parse(readFileSync(file, "utf8")) as Claim; } catch { holder = { pid: 0, at: 0 }; }
		if (pidAlive(holder.pid) && now - holder.at < CLAIM_TTL_MS) return { ok: false, holder };
		try { rmSync(file); } catch { /* raced with another cleaner; retry */ }
	}
	return { ok: false, holder: { pid: 0, at: now } };
}
