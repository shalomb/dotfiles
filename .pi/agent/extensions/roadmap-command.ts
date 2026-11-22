/**
 * /map — big-picture roadmap: vision, objectives and key results, goals (gantt), backlog.
 * AGENT_CONTEXT: read-only overlay; no agent turn, no tokens. Disposable: q/Esc closes it and leaves nothing in the transcript.
 * ARCHITECTURE: data load here; layout in _lib/roadmap-view.ts; keys in _lib/roadmap-nav.ts.
 * DESIGN_PATTERN: inverted spine with collapsible nodes; key-result checks run in the background and fill in live.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth } from "@earendil-works/pi-tui";
import { goalsDir, parseGoal, storeDir, type Goal } from "./_lib/goal.ts";
import { keyResultsHash, parseKeyResults } from "./_lib/kr.ts";
import type { Check } from "./_lib/next-hop.ts";
import { type Action, initialCollapsed, navigate, type NavState } from "./_lib/roadmap-nav.ts";
import { type GoalLite, type RoadmapInput, renderRoadmap, type Tone } from "./_lib/roadmap-view.ts";

const END_STATE = "docs/explanation/end-state-evolution.md";

function loadGoals(store: string): GoalLite[] {
	const dirs = [goalsDir(store), join(goalsDir(store), "archive")].filter(existsSync);
	const seen = new Map<string, GoalLite>();
	for (const dir of dirs)
		for (const f of readdirSync(dir).filter((f) => f.endsWith(".md"))) {
			let g: Goal | undefined;
			try { g = parseGoal(readFileSync(join(dir, f), "utf8")); } catch { g = undefined; }
			if (g && !seen.has(g.id)) seen.set(g.id, { id: g.id, status: g.status, createdAt: g.createdAt, lockedAt: g.doneCheck?.lockedAt, closedAt: g.closedAt, serves: g.serves });
		}
	return [...seen.values()];
}

const KEYS: [string, Action][] = [
	["up", "up"], ["k", "up"], ["down", "down"], ["j", "down"],
	["return", "toggle"], ["space", "toggle"], ["left", "collapse"], ["h", "collapse"], ["right", "expand"], ["l", "expand"],
	["-", "collapse-all"], ["+", "expand-all"], ["=", "expand-all"],
	["pageUp", "page-up"], ["pageDown", "page-down"], ["g", "top"], ["shift+g", "bottom"], ["G", "bottom"],
	["escape", "quit"], ["q", "quit"],
];

export default function (pi: ExtensionAPI) {
	pi.registerCommand("map", {
		description: "Big-picture roadmap: vision, objectives, key results, goals gantt, backlog (no agent turn)",
		handler: async (_args: string, ctx: any) => {
			const git = async (...a: string[]) => (await pi.exec("git", a, { cwd: ctx.cwd })).stdout.trim();
			const root = await git("rev-parse", "--show-toplevel");
			const mdPath = join(root, END_STATE);
			if (!existsSync(mdPath)) return ctx.ui.notify(`/map: no ${END_STATE} in this repo`, "error");
			const md = readFileSync(mdPath, "utf8");
			const store = storeDir(process.env, homedir(), await git("rev-parse", "--path-format=absolute", "--git-common-dir"));
			const brief = await pi.exec("todo", ["brief", "--json"], { cwd: root, timeout: 10_000 }).catch(() => undefined);
			let backlogOpen: number | undefined;
			try { const o = JSON.parse(brief?.stdout ?? "").open; backlogOpen = Array.isArray(o) ? o.length : typeof o === "number" ? o : undefined; } catch { /* unknown */ }
			const approved = /^Approved: \S+ (\S+)\s*$/m.exec(md)?.[1] === keyResultsHash(md);
			const input: RoadmapInput = { md, goals: loadGoals(store), backlogOpen, approved, now: new Date() };

			if (ctx.mode !== "tui") {
				ctx.ui.notify(renderRoadmap(input, { width: 100, collapsed: new Set() }).lines.join("\n"), "info");
				return;
			}

			await ctx.ui.custom<void>((tui: any, theme: any, _kb: any, done: () => void) => {
				let state: NavState = { cursor: "vision", collapsed: new Set(), scroll: 0 };
				let seeded = false;
				let cancelled = false;
				const paint = (t: Tone, s: string) => theme.fg(t, s);
				// Run every key-result check in the background; the view shows ◌ until they land.
				// pi runs on Node, not Bun: spawn through pi.exec, and never let a check crash pi.
				const run = async (cmd: string): Promise<number> => {
					try {
						const r = await pi.exec("bash", ["-c", cmd], { cwd: root, timeout: 300_000 });
						return r.killed ? 124 : r.code;
					} catch {
						return 126;
					}
				};
				(async () => {
					const results: Check[] = [];
					for (const kr of parseKeyResults(md)) {
						if (cancelled) return;
						results.push({ id: kr.id, exit: await run(kr.check) });
					}
					if (cancelled) return;
					input.results = results;
					if (!seeded) {
						const byObj: Record<string, number[]> = {};
						let obj = "";
						for (const line of md.split("\n")) {
							const o = /^### (O\d+)\./.exec(line);
							if (o) obj = o[1];
							const k = /^- \*\*(KR-\d+\.\d+)\*\*/.exec(line);
							if (k && obj) (byObj[obj] ??= []).push(results.find((r) => r.id === k[1])?.exit ?? 1);
						}
						for (const k of initialCollapsed(byObj)) state.collapsed.add(k);
						seeded = true;
					}
					tui.requestRender();
				})().catch(() => undefined);
				// Overlay is 90% of the terminal; the footer (END STATE, Next, key help) is pinned
				// so the bottom-anchored lines are always visible, and only the body scrolls.
				const FOOTER = 3;
				const viewHeight = () => Math.max(5, Math.floor((process.stdout.rows || 40) * 0.9) - FOOTER - 1);
				let last = renderRoadmap(input, { width: 80, collapsed: state.collapsed });
				return {
					render(width: number): string[] {
						const w = Math.max(30, width - 2);
						last = renderRoadmap(input, { width: w, collapsed: state.collapsed, cursor: state.cursor, paint });
						const bodyAll = last.lines.slice(0, -2);
						const h = viewHeight();
						const body = bodyAll.slice(state.scroll, state.scroll + h);
						const more = bodyAll.length > h ? ` · ${state.scroll + 1}-${Math.min(bodyAll.length, state.scroll + h)}/${bodyAll.length}` : "";
						const help = theme.fg("dim", `↑↓ move · ⏎ fold · -/+ all · PgUp/PgDn${more} · q close`);
						return [...body, ...last.lines.slice(-2), help].map((l) => truncateToWidth(` ${l}`, width));
					},
					handleInput(data: string): void {
						const a = KEYS.find(([k]) => matchesKey(data, k as any) || data === k)?.[1];
						if (!a) return;
						state = navigate(state, a, last.heads, viewHeight());
						if (state.closed) { cancelled = true; done(); return; }
						tui.requestRender();
					},
					invalidate() {},
				};
			}, { overlay: true, overlayOptions: { width: "90%", maxHeight: "90%", anchor: "center" } });
		},
	});
}
