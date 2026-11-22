// Vendored from ~/.config/goals-system (platform/goal-core/src/kr.ts + next-hop.ts runCheck/krStatus): /plan reads the end-state doc
// and must not depend on the goals-system checkout. Debt: dedupe if a shared package appears (goals-system ADR-0002).
import { createHash } from "node:crypto";

export interface KeyResult {
	id: string;
	sentence: string;
	check: string;
}

const KR_LINE = /^- \*\*KR-\d+\.\d+\*\*/;
const KR_FULL = /^- \*\*(KR-\d+\.\d+)\*\* (.+?) — check: `(.+)`\s*$/;

// KR lines excluding those in fenced code blocks (for parseKeyResults).
function krLinesExcludingFenced(markdown: string): string[] {
	let fenced = false;
	const out: string[] = [];
	for (const line of markdown.split("\n")) {
		if (line.startsWith("```")) fenced = !fenced;
		else if (!fenced && KR_LINE.test(line)) out.push(line);
	}
	return out;
}

// All KR lines including those in fenced code blocks (for keyResultsHash).
function krLines(markdown: string): string[] {
	const out: string[] = [];
	for (const line of markdown.split("\n")) {
		if (KR_LINE.test(line)) out.push(line);
	}
	return out;
}

export function parseKeyResults(markdown: string): KeyResult[] {
	const out: KeyResult[] = [];
	for (const line of krLinesExcludingFenced(markdown)) {
		const m = KR_FULL.exec(line);
		if (m) out.push({ id: m[1], sentence: m[2], check: m[3] });
	}
	return out;
}

export function keyResultsHash(markdown: string): string {
	const body = krLines(markdown).map((l) => `${l}\n`).join("");
	return createHash("sha256").update(body).digest("hex").slice(0, 16);
}

export interface Check { id: string; exit: number }

export async function runCheck(cmd: string, cwd?: string): Promise<{ exit: number; out: string }> {
	const p = Bun.spawn(["bash", "-c", cmd], { stdout: "pipe", stderr: "pipe", cwd, timeout: 300_000 });
	const [out, err, exit] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
	return { exit, out: `${out}${err}` };
}

/** Run every key result check in file order; exit codes only (injectable runner). */
export async function krStatus(md: string, run: typeof runCheck = runCheck): Promise<Check[]> {
	const results: Check[] = [];
	for (const kr of parseKeyResults(md)) results.push({ id: kr.id, exit: (await run(kr.check)).exit });
	return results;
}
