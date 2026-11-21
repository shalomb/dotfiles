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
	const lines: string[] = ["┌─ Context & Details ─────────────────────────"];

	for (const sec of opts.sections) {
		lines.push(`├─ ${sec.title}`);
		if (!sec.items.length) {
			lines.push("│   (none)");
		} else {
			for (const item of sec.items) {
				const prefix = sec.glyph ? `${sec.glyph} ` : "";
				lines.push(`│   ${prefix}${item}`);
			}
		}
	}

	lines.push("├─ Outcome");
	lines.push(`│   ${opts.outcome}`);

	const head = `${opts.statusGlyph} ${opts.statusLabel} · ${opts.id}`;
	lines.push(`└─ ${head}`);

	if (opts.closedInfo) {
		lines.push(`   Closed ${opts.closedInfo}`);
	}

	if (opts.nextAction) {
		lines.push(`→ Next: ${opts.nextAction}`);
	}

	return lines.join("\n");
}
