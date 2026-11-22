// AGENT_CONTEXT: render progress toward the end state as a bottom-anchored spine card.
// ARCHITECTURE: pure renderEndStateMap(md, results) + CLI main that runs every KR check via next-hop.krStatus.
// DESIGN_PATTERN: one spine node per objective (### O<n>. heading) with its score; KRs as ✓/✗/⊘ items;
// overall bar and the next hop sit last, closest to the prompt.
import { keyResultsHash, parseKeyResults } from "./kr.ts";
import { type Check, krStatus, nextStep } from "./next-hop.ts";

const BLOCKED = new Set([124, 126, 127, 137, 143]);
const OBJECTIVE = /^### (O\d+\..+?)\s*$/;
const KR_ID = /^- \*\*(KR-\d+\.\d+)\*\*/;

const mark = (exit: number | undefined) => (exit === 0 ? "✓" : exit !== undefined && BLOCKED.has(exit) ? "⊘" : "✗");

function bar(done: number, total: number, width = 20): string {
	const fill = total ? Math.round((done / total) * width) : 0;
	return `${"█".repeat(fill)}${"░".repeat(width - fill)} ${total ? Math.round((done / total) * 100) : 0}%`;
}

/** Cut `s` to `width` characters, ending in an ellipsis. */
const fit = (s: string, width?: number) => {
	const cs = [...s];
	return width && cs.length > width ? `${cs.slice(0, width - 1).join("").trimEnd()}…`.padEnd(width, " ").slice(0, width) : s;
};

export function renderEndStateMap(md: string, results: Check[], opts: { approved: boolean; width?: number }): string {
	const exits = new Map(results.map((r) => [r.id, r.exit]));
	const sentences = new Map(parseKeyResults(md).map((k) => [k.id, k.sentence]));
	const objectives: { title: string; krs: string[] }[] = [];
	let fenced = false;
	for (const line of md.split("\n")) {
		if (line.startsWith("```")) fenced = !fenced;
		if (fenced) continue;
		const o = OBJECTIVE.exec(line);
		if (o) objectives.push({ title: o[1], krs: [] });
		const k = KR_ID.exec(line);
		if (k && objectives.length && sentences.has(k[1])) objectives.at(-1)?.krs.push(k[1]);
	}

	const lines: string[] = [];
	objectives.forEach((o, i) => {
		const green = o.krs.filter((id) => exits.get(id) === 0).length;
		if (i > 0) lines.push("│");
		lines.push(`${i === 0 ? "┌─" : "├─"} ${o.title}  ${o.krs.length ? `${green}/${o.krs.length}` : "—"}`);
		for (const id of o.krs) lines.push(fit(`│    ${mark(exits.get(id))} ${id} ${sentences.get(id)}`, opts.width));
	});

	const total = objectives.reduce((n, o) => n + o.krs.length, 0);
	const done = objectives.reduce((n, o) => n + o.krs.filter((id) => exits.get(id) === 0).length, 0);
	const glyph = done === total ? "●" : done === 0 ? "○" : "◐";
	lines.push("│");
	lines.push(`└─ ${glyph} END STATE · ${done}/${total} ${bar(done, total)}`);

	const step = nextStep({ approved: opts.approved ? "ok" : "no", hash: "ok", results });
	let next: string;
	if (step.kind === "drive") next = `drive ${step.kr}`;
	else if (step.reason === "not-approved") next = "re-approve the key-result hash";
	else if (step.reason === "blocked") next = `blocked check on ${results.filter((r) => BLOCKED.has(r.exit)).map((r) => r.id).join(", ")}`;
	else next = step.reason;
	lines.push(`→ Next: ${next}`);
	return lines.join("\n");
}

if (import.meta.main) {
	const md = await Bun.file("docs/explanation/end-state-evolution.md").text();
	const approved = /^Approved: \S+ (\S+)\s*$/m.exec(md)?.[1] === keyResultsHash(md);
	console.log(renderEndStateMap(md, await krStatus(md), { approved, width: process.stdout.columns || 100 }));
}
