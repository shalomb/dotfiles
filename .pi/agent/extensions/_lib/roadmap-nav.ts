// AGENT_CONTEXT: keyboard state for the /map roadmap overlay (cursor over spine nodes, collapse, scroll, close).
// DESIGN_PATTERN: pure reducer; the command maps raw keys to Action and re-renders.
export type Action = "up" | "down" | "toggle" | "collapse" | "expand" | "collapse-all" | "expand-all" | "page-up" | "page-down" | "top" | "bottom" | "quit";
export interface NavState { cursor: string; collapsed: Set<string>; scroll: number; closed?: boolean }
export interface Head { key: string; line: number }

/** Collapse objectives whose key results are all green (exit codes per objective key). */
export function initialCollapsed(exitsByObjective: Record<string, number[]>): Set<string> {
	return new Set(Object.entries(exitsByObjective).filter(([, ex]) => ex.length && ex.every((e) => e === 0)).map(([k]) => k));
}

export function navigate(s: NavState, a: Action, heads: Head[], viewHeight: number): NavState {
	const i = Math.max(0, heads.findIndex((h) => h.key === s.cursor));
	const at = (j: number) => heads[Math.min(heads.length - 1, Math.max(0, j))]?.key ?? s.cursor;
	const collapsed = new Set(s.collapsed);
	let { cursor, scroll } = s;
	switch (a) {
		case "quit": return { ...s, closed: true };
		case "up": cursor = at(i - 1); break;
		case "down": cursor = at(i + 1); break;
		case "top": cursor = at(0); scroll = 0; break;
		case "bottom": cursor = at(heads.length - 1); break;
		case "toggle": collapsed.has(cursor) ? collapsed.delete(cursor) : collapsed.add(cursor); break;
		case "collapse": collapsed.add(cursor); break;
		case "expand": collapsed.delete(cursor); break;
		case "collapse-all": for (const h of heads) collapsed.add(h.key); break;
		case "expand-all": collapsed.clear(); break;
		case "page-up": scroll = Math.max(0, scroll - viewHeight); return { cursor, collapsed, scroll };
		case "page-down": scroll += viewHeight; return { cursor, collapsed, scroll };
	}
	const line = heads.find((h) => h.key === cursor)?.line ?? 0;
	if (line < scroll) scroll = line;
	if (line >= scroll + viewHeight - 1) scroll = line - viewHeight + 1;
	return { cursor, collapsed, scroll: Math.max(0, scroll) };
}
