// TUI Card Module: shared primitives for scannable, inverted / bottom-anchored terminal cards.
// Conforms to the inverted manpage and HUD pattern:
// Context/Specs at top -> Proof/Done-check in middle -> Outcome & Status badge at bottom -> Next Action at prompt.

export interface InvertedCardSection {
	title: string;
	items: string[];
	glyph?: string;
}

export interface InvertedCardOptions {
	status: string;
	statusLabel: string;
	statusGlyph: string;
	id: string;
	outcome: string;
	sections: InvertedCardSection[];
	nextAction?: string;
	closedInfo?: string;
}

/**
 * Render a card in bottom-anchored (inverted) order.
 * Ensures the primary focus (Status, ID, Outcome, and Next action) sits closest to the terminal prompt.
 */
export function renderInvertedCard(opts: InvertedCardOptions): string {
	// Scannable spine: one node per section, a bare spine line between nodes,
	// counts on multi-item nodes, empty nodes on one line, every item bulleted.
	const nodes: string[][] = opts.sections.map((sec) => {
		if (!sec.items.length) return [`${sec.title}: none`];
		const head = sec.items.length > 1 ? `${sec.title} (${sec.items.length})` : sec.title;
		return [head, ...sec.items.map((item) => `${sec.glyph ?? "·"} ${item}`)];
	});
	nodes.push(["Outcome", opts.outcome]);

	const lines: string[] = [];
	nodes.forEach(([head, ...items], i) => {
		if (i > 0) lines.push("│");
		lines.push(`${i === 0 ? "┌─" : "├─"} ${head}`);
		for (const item of items) lines.push(`│    ${item}`);
	});
	lines.push("│");
	lines.push(`└─ ${opts.statusGlyph} ${opts.statusLabel} · ${opts.id}`);
	if (opts.closedInfo) lines.push(`   Closed ${opts.closedInfo}`);
	if (opts.nextAction) lines.push(`→ Next: ${opts.nextAction}`);
	return lines.join("\n");
}
