// AGENT_CONTEXT: the big-picture roadmap view behind /map: vision, objectives, key results, goals (gantt), backlog.
// ARCHITECTURE: pure renderRoadmap(input, opts) -> lines + head positions; roadmap-command.ts hosts it in an overlay.
// DESIGN_PATTERN: inverted spine, scannable down the left: one collapsible node per section (▾/▸), context on top,
// overall progress and the next hop last, closest to the prompt. Text is built as tone segments so width
// truncation never cuts an ANSI sequence; `paint` maps tones to soft theme colours.
import type { Check } from "./next-hop.ts";
import { nextStep } from "./next-hop.ts";

export type Tone = "text" | "muted" | "dim" | "accent" | "success" | "warning" | "error";
export interface GoalLite { id: string; status: string; createdAt: string; lockedAt?: string; closedAt: string; serves?: string }
export interface RoadmapInput {
	md: string;
	/** undefined while the key-result checks are still running. */
	results?: Check[];
	goals: GoalLite[];
	backlogOpen?: number;
	approved: boolean;
	now: Date;
}
export interface RoadmapOpts {
	width: number;
	collapsed: Set<string>;
	cursor?: string;
	paint?: (tone: Tone, s: string) => string;
}
export interface Rendered { lines: string[]; heads: { key: string; line: number }[] }

type Seg = [Tone, string];
const BLOCKED = new Set([124, 126, 127, 137, 143]);
const GOAL_GLYPH: Record<string, [string, Tone]> = { active: ["▶", "accent"], closed: ["●", "success"], dropped: ["✗", "muted"], draft: ["○", "warning"] };

function bar(done: number, total: number, width: number): Seg[] {
	const fill = total ? Math.round((done / total) * width) : 0;
	return [["success", "█".repeat(fill)], ["dim", "░".repeat(width - fill)]];
}

function parseDoc(md: string) {
	const vision = /^## Vision\s*\n+([^\n]+)/m.exec(md)?.[1]?.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? "";
	const objectives: { key: string; title: string; krs: { id: string; sentence: string }[] }[] = [];
	let fenced = false;
	for (const line of md.split("\n")) {
		if (line.startsWith("```")) fenced = !fenced;
		if (fenced) continue;
		const o = /^### ((O\d+)\..+?)\s*$/.exec(line);
		if (o) objectives.push({ key: o[2], title: o[1], krs: [] });
		const k = /^- \*\*(KR-\d+\.\d+)\*\* (.+?) — check: `.+`\s*$/.exec(line);
		if (k && objectives.length) objectives.at(-1)?.krs.push({ id: k[1], sentence: k[2] });
	}
	return { vision, objectives };
}

const t = (iso: string | undefined) => (iso ? Date.parse(iso) : Number.NaN);
const day = (ms: number) => new Date(ms).toISOString().slice(5, 10);

/** Most recent goals shown in the gantt; older ones fold into a count line. */
export const GANTT_ROWS = 12;

function gantt(goals: GoalLite[], now: Date, width: number): Seg[][] {
	const all = [...goals].filter((g) => !Number.isNaN(t(g.createdAt))).sort((a, b) => t(a.createdAt) - t(b.createdAt));
	if (!all.length) return [[["muted", "no goals yet"]]];
	const hidden = Math.max(0, all.length - GANTT_ROWS);
	const sorted = all.slice(hidden);
	const t0 = t(sorted[0].createdAt);
	const t1 = Math.max(now.getTime(), ...sorted.map((g) => t(g.closedAt) || 0));
	const label = Math.min(24, Math.max(...sorted.map((g) => g.id.length)), Math.max(8, Math.floor(width * 0.4)));
	const cols = Math.max(4, width - label - 1);
	const col = (ms: number) => Math.min(cols - 1, Math.max(0, Math.round(((ms - t0) / Math.max(1, t1 - t0)) * (cols - 1))));
	const rows: Seg[][] = [];
	if (hidden) rows.push([["muted", `+ ${hidden} earlier goal${hidden === 1 ? "" : "s"}`]]);
	rows.push([["dim", `${" ".repeat(label + 1)}${day(t0)}${" ".repeat(Math.max(1, cols - 10))}${day(t1)}`]]);
	for (const g of sorted) {
		const s = col(t(g.createdAt));
		const end = g.status === "closed" || g.status === "dropped" ? t(g.closedAt) || t1 : now.getTime();
		const e = Math.max(s, col(end));
		// Drafting (░) runs until the lock; a goal never locked is drafting throughout.
		const l = g.lockedAt ? Math.min(e, Math.max(s, col(t(g.lockedAt)))) : e;
		const [glyph, tone] = GOAL_GLYPH[g.status] ?? ["○", "muted"];
		const name = g.id.length > label ? `${g.id.slice(0, label - 1)}…` : g.id.padEnd(label);
		rows.push([["text", `${name} `], ["text", " ".repeat(s)], ["dim", "░".repeat(l - s)], [tone, "█".repeat(Math.max(0, e - l))], [tone, glyph]]);
	}
	return rows;
}

function fit(segs: Seg[], width: number): Seg[] {
	const out: Seg[] = [];
	let left = width;
	const total = segs.reduce((n, [, s]) => n + [...s].length, 0);
	if (total <= width) return segs;
	left = width - 1;
	for (const [tone, s] of segs) {
		const cs = [...s];
		if (cs.length <= left) {
			out.push([tone, s]);
			left -= cs.length;
		} else {
			out.push([tone, `${cs.slice(0, left).join("")}`]);
			break;
		}
	}
	out.push(["muted", "…"]);
	return out;
}

export function renderRoadmap(input: RoadmapInput, opts: RoadmapOpts): Rendered {
	const paint = opts.paint ?? ((_t: Tone, s: string) => s);
	const { vision, objectives } = parseDoc(input.md);
	const exits = new Map((input.results ?? []).map((r) => [r.id, r.exit]));
	const pending = input.results === undefined;
	const mark = (id: string): Seg => {
		if (pending) return ["dim", "◌"];
		const e = exits.get(id);
		return e === 0 ? ["success", "✓"] : e !== undefined && BLOCKED.has(e) ? ["warning", "⊘"] : ["error", "✗"];
	};

	const nodes: { key: string; head: Seg[]; body: Seg[][] }[] = [];
	nodes.push({ key: "vision", head: [["accent", "◆ VISION"]], body: [[["text", vision]]] });
	for (const o of objectives) {
		const green = o.krs.filter((k) => exits.get(k.id) === 0).length;
		const score: Seg[] = pending ? [["dim", `… /${o.krs.length}`]] : [...bar(green, o.krs.length, 10), ["muted", ` ${green}/${o.krs.length}`]];
		const body: Seg[][] = [];
		for (const k of o.krs) {
			body.push([mark(k.id), ["text", ` ${k.id} `], ["muted", k.sentence]]);
			for (const g of input.goals.filter((g) => g.serves === k.id)) {
				const [glyph, tone] = GOAL_GLYPH[g.status] ?? ["○", "muted"];
				body.push([["dim", "  ↳ "], ["text", `${g.id} `], [tone, `${glyph} ${g.status}`]]);
			}
		}
		nodes.push({ key: o.key, head: [["text", `${o.title}  `], ...score], body });
	}
	const active = input.goals.filter((g) => g.status === "active").length;
	const closed = input.goals.filter((g) => g.status === "closed").length;
	nodes.push({
		key: "goals",
		head: [["text", "GOALS  "], ["muted", `${input.goals.length} · ${active} active · ${closed} closed`]],
		body: gantt(input.goals, input.now, opts.width - 5),
	});
	nodes.push({ key: "backlog", head: [["text", "BACKLOG  "], ["muted", input.backlogOpen === undefined ? "unknown" : `${input.backlogOpen} open`]], body: [] });

	const lines: string[] = [];
	const heads: Rendered["heads"] = [];
	const emit = (segs: Seg[]) => lines.push(fit(segs, opts.width).map(([tone, s]) => (s ? paint(tone, s) : s)).join(""));
	nodes.forEach((n, i) => {
		if (i > 0) emit([["dim", "│"]]);
		const open = !opts.collapsed.has(n.key);
		const head: Seg[] = opts.cursor === n.key ? n.head.map(([, s]) => ["accent", s] as Seg) : n.head;
		heads.push({ key: n.key, line: lines.length });
		emit([["dim", i === 0 ? "┌─ " : "├─ "], ["muted", open && n.body.length ? "▾ " : n.body.length ? "▸ " : "▾ "], ...head]);
		if (open) for (const b of n.body) emit([["dim", "│    "], ...b]);
	});

	const total = objectives.reduce((n, o) => n + o.krs.length, 0);
	const done = [...exits.values()].filter((e) => e === 0).length;
	emit([["dim", "│"]]);
	if (pending) emit([["dim", "└─ "], ["dim", "◌ "], ["text", "END STATE · "], ["muted", "checking…"]]);
	else {
		const glyph = done === total ? "●" : done === 0 ? "○" : "◐";
		const pct = total ? Math.round((done / total) * 100) : 0;
		emit([["dim", "└─ "], [done === total ? "success" : "accent", `${glyph} `], ["text", `END STATE · ${done}/${total} `], ...bar(done, total, 20), ["text", ` ${pct}%`], ["muted", ` · ${active} goal${active === 1 ? "" : "s"} active`]]);
	}
	let next = "checking key results…";
	if (!pending) {
		const step = nextStep({ approved: input.approved ? "ok" : "no", hash: "ok", results: input.results ?? [] });
		if (step.kind === "drive") next = `drive ${step.kr}`;
		else if (step.reason === "not-approved") next = "re-approve the key-result hash";
		else if (step.reason === "blocked") next = `blocked check on ${(input.results ?? []).filter((r) => BLOCKED.has(r.exit)).map((r) => r.id).join(", ")}`;
		else next = step.reason;
	}
	emit([["accent", "→ "], ["text", `Next: ${next}`]]);
	return { lines, heads };
}
