/** Pure helpers for /card: arg parsing, validation, deterministic box rendering, prompt. */

export interface Metric {
	label: string;
	value: number;
	total?: number;
}
export type StatusState = "ok" | "partial" | "blocked";
const STATES: StatusState[] = ["ok", "partial", "blocked"];

export type Card =
	| { type: "summary"; title?: string; what: string; result: string; how: string; gaps: string }
	| { type: "scorecard"; title?: string; metrics: Metric[]; verified: boolean; gaps: string }
	| { type: "tldr"; line: string; gaps: string }
	| { type: "status"; title?: string; state: StatusState; done: string; blocked?: string; unknown?: string; next: string; gaps: string }
	| { type: "index"; title?: string; what: string; where: string; how: string; output: string; gaps: string };

export type CardType = Card["type"];

/** One entry per card type. To add a type: extend `Card`, add a spec here, add tests. */
interface Spec {
	required: string[]; // non-blank string fields
	check?: (c: any) => string | undefined; // extra validation
	render: (c: any, width: number) => string;
	hint: string; // fields hint for the model prompt
}

const blank = (s: unknown) => typeof s !== "string" || !s.trim();
const title = (base: string, c: { title?: string }) => (c.title ? `${base}: ${c.title}` : base);
const dash = (s?: string) => (blank(s) ? "-" : (s as string));

const SPECS: Record<CardType, Spec> = {
	summary: {
		required: ["what", "result", "how"],
		hint: "what, result, how, gaps (optional title)",
		render: (c, w) => box(title("SUMMARY", c), [["What", c.what], ["Result", c.result], ["How", c.how], ["Gaps", c.gaps]], w),
	},
	scorecard: {
		required: [],
		check: (c) => (!Array.isArray(c.metrics) || c.metrics.length === 0 ? "metrics must be a non-empty array" : undefined),
		hint: "metrics [{label,value,total?}], verified (true only if you checked the outcome), gaps (optional title)",
		render: (c, w) => {
			const rows: Array<[string, string]> = (c.metrics as Metric[]).map((m) => {
				if (m.total && m.total > 0) {
					const f = m.value / m.total;
					return [m.label, `${m.value}/${m.total}  ${(f * 100).toFixed(1)}%  ${bar(f)}`];
				}
				return [m.label, String(m.value)];
			});
			rows.push(["Verified", c.verified ? "yes" : "no"], ["Gaps", c.gaps]);
			return box(title("SCORECARD", c), rows, w);
		},
	},
	tldr: {
		required: ["line"],
		hint: "line (one sentence headline), gaps",
		render: (c) => {
			const mark = c.gaps.trim().toLowerCase() === "none" ? "" : `  (unverified: ${c.gaps.trim()})`;
			return `TL;DR  ${c.line.trim()}${mark}`;
		},
	},
	status: {
		required: ["done", "next"],
		check: (c) => (STATES.includes(c.state) ? undefined : `state must be one of ${STATES.join("|")}`),
		hint: "state (ok|partial|blocked), done, blocked?, unknown?, next, gaps (optional title)",
		render: (c, w) =>
			box(
				`${title("STATUS", c)} [${String(c.state).toUpperCase()}]`,
				[["Done", c.done], ["Blocked", dash(c.blocked)], ["Unknown", dash(c.unknown)], ["Next", c.next], ["Gaps", c.gaps]],
				w,
			),
	},
	index: {
		required: ["what", "where", "how", "output"],
		hint: "what, where (paths/repos/hosts), how (command/script), output (artifact paths), gaps (optional title)",
		render: (c, w) =>
			box(title("INDEX", c), [["What", c.what], ["Where", c.where], ["How", c.how], ["Output", c.output], ["Gaps", c.gaps]], w),
	},
};

export const CARD_TYPES = Object.keys(SPECS) as CardType[];

export function parseCardArgs(args: string): { type: CardType } | { error: string } {
	const t = args.trim().toLowerCase() || "summary";
	if ((CARD_TYPES as string[]).includes(t)) return { type: t as CardType };
	return { error: `Unknown card type "${t}". Usage: /card [${CARD_TYPES.join("|")}]` };
}

export function validateCard(c: Card): string | undefined {
	const spec = SPECS[c.type];
	if (!spec) return "unknown card type";
	if (blank((c as any).gaps)) return 'gaps is required (use "none" if there are none)';
	const stateErr = c.type === "status" ? spec.check?.(c) : undefined;
	if (stateErr) return stateErr;
	for (const k of spec.required) if (blank((c as any)[k])) return `${k} is required`;
	return spec.check?.(c);
}

const len = (s: string) => [...s].length;

function wrap(text: string, width: number): string[] {
	const out: string[] = [];
	let cur = "";
	for (const word of text.split(/\s+/).filter(Boolean)) {
		let w = word;
		while (len(w) > width) {
			if (cur) (out.push(cur), (cur = ""));
			out.push([...w].slice(0, width).join(""));
			w = [...w].slice(width).join("");
		}
		if (!cur) cur = w;
		else if (len(cur) + 1 + len(w) <= width) cur += ` ${w}`;
		else (out.push(cur), (cur = w));
	}
	if (cur) out.push(cur);
	return out.length ? out : [""];
}

/** Rows are [label, text]; label column is padded, text wraps in the remainder.
 * Inverted box layout: header/title is anchored on the bottom border, closest to the prompt line.
 */
function box(title: string, rows: Array<[string, string]>, width: number): string {
	const inner = Math.max(20, width) - 4; // "│ " + " │"
	const labelW = Math.max(0, ...rows.map(([l]) => len(l)));
	const lines: string[] = [];
	for (const [label, text] of rows) {
		const textW = Math.max(8, inner - (labelW ? labelW + 2 : 0));
		wrap(text, textW).forEach((part, i) => {
			const left = labelW ? (i === 0 ? label : "").padEnd(labelW) + "  " : "";
			lines.push(left + part);
		});
	}
	const top = `┌${"─".repeat(inner + 2)}┐`;
	const foot = `─ ${title} `;
	const bottom = `└${foot}${"─".repeat(Math.max(0, inner + 2 - len(foot)))}┘`;
	const body = lines.map((l) => `│ ${l}${" ".repeat(Math.max(0, inner - len(l)))} │`);
	return [top, ...body, bottom].join("\n");
}

const BAR = 10;
function bar(frac: number): string {
	const n = Math.max(0, Math.min(BAR, Math.round(frac * BAR)));
	return "█".repeat(n) + "░".repeat(BAR - n);
}

export function renderCard(c: Card, width = 72): string {
	return SPECS[c.type].render(c, width);
}

export function buildCardPrompt(type: CardType): string {
	return [
		`Produce a ${type} card of this session by calling the \`card\` tool with type "${type}".`,
		`Fields: ${SPECS[type].hint}.`,
		"Rules: use only facts already established in this session; do not run commands or do new work.",
		'Anything not confirmed goes in gaps as unverified; use "none" only if everything was verified.',
		"After the tool returns, reply with the rendered card verbatim and nothing else.",
	].join("\n");
}
