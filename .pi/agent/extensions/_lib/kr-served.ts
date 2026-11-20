// AGENT_CONTEXT: which commits serve which key result (Serves: trailers + refs/notes/verify notes); unserved ones are UNPROVEN.
import { readFileSync } from "node:fs";
import { parseKeyResults } from "./kr.ts";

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

const SERVES = /^Serves:\s*(.+)$/gm;
export function parseServes(text: string): string[] {
	const out: string[] = [];
	for (const m of text.matchAll(SERVES)) out.push(...(m[1].match(/KR-\d+\.\d+/g) ?? []));
	return out;
}

function git(args: string[]): string {
	const r = Bun.spawnSync(["git", ...args]);
	return r.exitCode === 0 ? r.stdout.toString() : "";
}

export function collectCommits(): Commit[] {
	const map = new Map<string, string[]>();
	const SEP = "\u001e";
	for (const rec of git(["log", `--format=%H${SEP}%(trailers:key=Serves,valueonly)${SEP}END`]).split(`${SEP}END`)) {
		const [sha, body] = rec.trim().split(SEP);
		if (sha) map.set(sha, parseServes(`Serves: ${(body ?? "").split("\n").join(" ")}`));
	}
	for (const line of git(["notes", "--ref=verify", "list"]).split("\n")) {
		const [, sha] = line.trim().split(/\s+/);
		if (!sha) continue;
		map.set(sha, [...(map.get(sha) ?? []), ...parseServes(git(["notes", "--ref=verify", "show", sha]))]);
	}
	return [...map].map(([sha, serves]) => ({ sha, serves }));
}

if (import.meta.main) {
	const krs = parseKeyResults(readFileSync("docs/explanation/end-state-evolution.md", "utf8")).map((k) => k.id);
	const served = servedBy(krs, collectCommits());
	for (const s of served) console.log(s.shas.length ? `${s.kr} served by ${s.shas[0].slice(0, 7)}` : `${s.kr} UNPROVEN`);
	process.exit(served.some((s) => s.shas.length === 0) ? 1 : 0);
}
