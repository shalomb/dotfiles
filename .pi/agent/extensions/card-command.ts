/**
 * /card [summary|scorecard|tldr|status|index]
 * Renders a compact, deterministic card of the session. The model supplies
 * field values via the `card` tool; layout is rendered by code (_lib/card.ts).
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { buildCardPrompt, CARD_TYPES, parseCardArgs, renderCard, validateCard, type Card } from "./_lib/card.ts";

const Params = Type.Object({
	type: Type.Union(CARD_TYPES.map((t) => Type.Literal(t))),
	title: Type.Optional(Type.String()),
	what: Type.Optional(Type.String()),
	result: Type.Optional(Type.String()),
	how: Type.Optional(Type.String()),
	line: Type.Optional(Type.String()),
	state: Type.Optional(Type.Union([Type.Literal("ok"), Type.Literal("partial"), Type.Literal("blocked")])),
	done: Type.Optional(Type.String()),
	blocked: Type.Optional(Type.String()),
	unknown: Type.Optional(Type.String()),
	next: Type.Optional(Type.String()),
	where: Type.Optional(Type.String()),
	output: Type.Optional(Type.String()),
	metrics: Type.Optional(
		Type.Array(Type.Object({ label: Type.String(), value: Type.Number(), total: Type.Optional(Type.Number()) })),
	),
	verified: Type.Optional(Type.Boolean()),
	gaps: Type.String({ description: 'Unverified items / open gaps; "none" if fully verified' }),
});

export default function (pi: ExtensionAPI) {
	pi.registerTool({
		name: "card",
		label: "Card",
		description: "Render a summary, scorecard, tldr, status or index card from fields. Layout is done by code; supply facts only.",
		promptSnippet: "Render a summary/scorecard/tldr/status/index card (used by /card)",
		parameters: Params,
		async execute(_id, params: any) {
			const card = { verified: false, ...params } as Card;
			const err = validateCard(card);
			if (err) return { content: [{ type: "text" as const, text: `Error: ${err}. Fix and retry.` }], details: { error: err } };
			const text = renderCard(card, Math.min(process.stdout.columns || 72, 100));
			return { content: [{ type: "text" as const, text }], details: { card } };
		},
	});

	pi.registerCommand("card", {
		description: `Render a session card: /card [${CARD_TYPES.join("|")}]`,
		getArgumentCompletions: (prefix: string) => {
			const m = CARD_TYPES.filter((t) => t.startsWith(prefix.toLowerCase()));
			return m.length ? m.map((t) => ({ value: t, label: t })) : null;
		},
		handler: async (args: string, ctx: any) => {
			const parsed = parseCardArgs(args);
			if ("error" in parsed) return ctx.ui.notify(parsed.error, "warning");
			const msg = buildCardPrompt(parsed.type);
			if (!ctx.isIdle()) {
				pi.sendUserMessage(msg, { deliverAs: "followUp" });
				ctx.ui.notify("Card queued as follow-up", "info");
			} else pi.sendUserMessage(msg);
		},
	});
}
