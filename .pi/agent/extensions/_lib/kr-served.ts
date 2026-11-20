// AGENT_CONTEXT: which commits serve which key result (Serves: trailers + refs/notes/verify notes); unserved ones are UNPROVEN.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseKeyResults } from "./kr.ts";
import { gateCoverage, parseHopCommit, replayHop, runCheckAt, ungated } from "./replay.ts";

export interface Commit {
	sha: string;
	serves: string[];
}

export function servedBy(krs: string[], commits: Commit[]): { kr: string; shas: string[] }[] {
	return krs.map((kr) => ({ kr, shas: commits.filter((c) => c.serves.includes(kr)).map((c) => c.sha) }));
}

export function unserved(krs: string[], commits: Commit[]): string[] {
	return servedBy(krs, commits).filter((s) => s.shas.length === 0).map((s) => s.kr);
}

const SERVES = /^Serves:[ \t]*(KR-\d+\.\d+)[ \t]*$/gm;
export function parseServes(text: string): string[] {
	return [...text.matchAll(SERVES)].map((m) => m[1]);
}

/** Evidence of a red-to-green check: a Check-Base: red line and a Check-Head: green line. */
export const hasCheckEvidence = (text: string): boolean =>
	/^Check-Base:[ \t]*red\b/m.test(text) && /^Check-Head:[ \t]*green\b/m.test(text);
const isWeak = (text: string): boolean => /^Verdict:[ \t]*weak[ \t]*$/im.test(text);
const provenServes = (text: string): string[] => (hasCheckEvidence(text) ? parseServes(text) : []);

function git(args: string[]): string {
	const r = Bun.spawnSync(["git", ...args]);
	return r.exitCode === 0 ? r.stdout.toString() : "";
}

export function collectCommits(): Commit[] {
	const map = new Map<string, string[]>();
	const SEP = "\u001e";
	for (const rec of git(["log", `--format=%H${SEP}%B${SEP}END`]).split(`${SEP}END`)) {
		const [sha, body] = rec.trim().split(SEP);
		if (sha) map.set(sha, provenServes(body ?? ""));
	}
	for (const line of git(["notes", "--ref=verify", "list"]).split("\n")) {
		const [, sha] = line.trim().split(/\s+/);
		if (!sha) continue;
		const note = git(["notes", "--ref=verify", "show", sha]);
		map.set(sha, isWeak(note) ? [] : [...(map.get(sha) ?? []), ...provenServes(note)]);
	}
	return [...map].map(([sha, serves]) => ({ sha, serves }));
}

async function replayAll(commits: Commit[], storeDir?: string): Promise<boolean> {
	const hops = [...new Set(commits.filter((c) => c.serves.length).map((c) => c.sha))].flatMap((sha) => {
		const hop = parseHopCommit(sha, git(["log", "-1", "--format=%B", sha]));
		return hop ? [hop] : [];
	});
	let bad = false;
	for (const hop of hops) {
		const base = hop.baseSha || git(["rev-parse", `${hop.sha}^`]).trim();
		const [b, h] = [await runCheckAt(".", base, hop.check), await runCheckAt(".", hop.sha, hop.check)];
		const stat = git(["diff", "--numstat", base, hop.sha]).split("\n").filter(Boolean).map((l) => l.split("\t"));
		const v = await replayHop(hop, {
			exitAtBase: b.exit,
			exitAtHead: h.exit,
			linesChanged: stat.reduce((n, r) => n + (Number(r[0]) || 0) + (Number(r[1]) || 0), 0),
			touchedPaths: stat.map((r) => r[2]),
		});
		console.log(v.ok ? `${hop.serves} replay ok ${hop.sha.slice(0, 7)}` : `${hop.serves} ${v.reason} ${hop.sha.slice(0, 7)}`);
		if (!v.ok) bad = true;
	}
	const log = storeDir ? join(storeDir, "trajectories.jsonl") : "";
	if (!log || !existsSync(log)) {
		console.log("gate check skipped: no trajectories.jsonl (pass --store <dir>)");
	} else {
		for (const c of ungated(gateCoverage(hops, readFileSync(log, "utf8")))) {
			console.log(`${c.serves} UNGATED ${c.sha.slice(0, 7)}`);
			bad = true;
		}
	}
	return bad;
}

if (import.meta.main) {
	const krs = parseKeyResults(readFileSync("docs/explanation/end-state-evolution.md", "utf8")).map((k) => k.id);
	const served = servedBy(krs, collectCommits());
	for (const s of served) console.log(s.shas.length ? `${s.kr} served by ${s.shas[0].slice(0, 7)}` : `${s.kr} UNPROVEN`);
	const argv = process.argv.slice(2);
	const si = argv.indexOf("--store");
	const replayBad = argv.includes("--replay") ? await replayAll(collectCommits(), si >= 0 ? argv[si + 1] : undefined) : false;
	process.exit(served.some((s) => s.shas.length === 0) || replayBad ? 1 : 0);
}
