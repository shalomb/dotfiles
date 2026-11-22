// Pure logic for plan replan, handoff parsing, roadmap proposal, and goal drafting.
// No fs, no TUI. Text in, text/values out.

import { parseKeyResults } from "./plan-kr";
import { krStatus, runCheck } from "./plan-kr";

export interface KeyResultRef {
	id: string;
	green: boolean;
}

export interface Handoff {
	found: boolean;
	decisions: string[];
	terms: string[];
}

export interface KeyResultInput {
	sentence: string;
	check: string;
}

export interface ObjectiveInput {
	title: string;
	krs: KeyResultInput[];
}

export interface KeyResultOutput {
	id: string;
	sentence: string;
	check: string;
}

export interface RoadmapProposal {
	doc: string;
	added: KeyResultOutput[];
}

export interface FirstGoal {
	outcome: string;
	done_check: { commands: string[] };
	serves: string;
}

/**
 * Offer replan only when all key results are green.
 */
export function offerReplan(krs: KeyResultRef[]): boolean {
	if (krs.length === 0) return false;
	return krs.every((kr) => kr.green);
}

/**
 * Parse a /grill-me session handoff format.
 * Extracts ticked [x] option labels from "## Qn [id] -- title" blocks.
 * Extracts "## TERMS" entries as "Term: definition".
 * Ignores REVIEW body and unticked options.
 */
export function readHandoff(text?: string): Handoff {
	if (!text) return { found: false, decisions: [], terms: [] };

	const decisions: string[] = [];
	const terms: string[] = [];

	const lines = text.split("\n");
	let inTerms = false;

	let prevTermLine: string | undefined;
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];

		// Check for TERMS section
		if (line === "## TERMS") {
			inTerms = true;
			prevTermLine = undefined;
			continue;
		}

		// If we were in TERMS and hit another ## section, we're out
		if (inTerms && line.startsWith("##") && line !== "## TERMS") {
			inTerms = false;
		}

		// Parse TERMS entries
		if (inTerms && line.trim() && !line.startsWith("##")) {
			// grill.ts renders terms at 2-space indent; wrapped continuations are also 2-space,
			// recognised by the previous line being too full to take this line's first word.
			const first = line.trim().split(/\s+/)[0];
			const wrapped = prevTermLine !== undefined && prevTermLine.length + 1 + first.length > 72;
			const match = line.match(/^ {2}(?! )(?!\[\?\])(.+?):\s+(.+)$/);
			if (match && !wrapped && !line.startsWith("    ")) {
				terms.push(`${match[1]}: ${match[2]}`);
				prevTermLine = line;
			} else if (wrapped && /^ {2}\S/.test(line)) {
				prevTermLine = line;
			} else prevTermLine = undefined;
		}

		// Parse question blocks: look for ticked option
		// A ticked option has [x] in the checkbox
		const questionMatch = line.match(/^## Q\d+ \[([^\]]+)\]/);
		if (questionMatch) {
			// Found a question block, look for the ticked option
			let j = i + 1;
			let foundTicked = false;
			while (j < lines.length) {
				const optionLine = lines[j];
				if (optionLine.startsWith("##")) break; // Next section
				if (optionLine.match(/^\s+\[x\]/)) {
					// Found ticked option, extract label
					// Format: "  [x] A. Label (RECOMMENDED)" or "  [x] A. Label"
					const labelMatch = optionLine.match(/^\s+\[x\]\s+[A-Z]\.\s+(.+?)(?:\s+\(RECOMMENDED\))?$/);
					if (labelMatch) {
						decisions.push(labelMatch[1]);
						foundTicked = true;
						break;
					}
				}
				j++;
			}
		}
	}

	return { found: decisions.length > 0 || terms.length > 0, decisions, terms };
}

/**
 * Generate a replan prompt that includes decisions and terms from handoff.
 */
export function replanPrompt({ doc, handoff }: { doc: string; handoff: Handoff }): string {
	if (!handoff.found) {
		return "No handoff available. Proposing roadmap without steering decisions.";
	}

	let prompt = "Replan based on handoff decisions:\n";
	for (const decision of handoff.decisions) {
		prompt += `  • ${decision}\n`;
	}

	if (handoff.terms.length > 0) {
		prompt += "\nTerms:\n";
		for (const term of handoff.terms) {
			prompt += `  • ${term}\n`;
		}
	}

	return prompt;
}

/**
 * Propose new roadmap objectives and key results.
 * Inserts objectives and KRs before "## Approval" line.
 * Numbers KRs after existing ones.
 * Rejects blank checks.
 * Leaves approval hash unchanged (for human to update).
 */
export function proposeRoadmap({ doc, objectives }: { doc: string; objectives: ObjectiveInput[] }): RoadmapProposal {
	// Parse existing key results to find the max objective and KR numbers
	const existing = parseKeyResults(doc);
	let maxObjNum = 0;
	let objCounts: Record<number, number> = {};

	for (const kr of existing) {
		const match = kr.id.match(/^KR-(\d+)\.(\d+)$/);
		if (match) {
			const objNum = parseInt(match[1], 10);
			const krNum = parseInt(match[2], 10);
			maxObjNum = Math.max(maxObjNum, objNum);
			if (!objCounts[objNum]) objCounts[objNum] = 0;
			objCounts[objNum] = Math.max(objCounts[objNum], krNum);
		}
	}

	// Generate new KRs with incrementing numbers
	const added: KeyResultOutput[] = [];
	const newContent: string[] = [];
	let currentObjNum = maxObjNum + 1;

	for (const obj of objectives) {
		newContent.push(`### O${currentObjNum}. ${obj.title}`, "");

		for (const kr of obj.krs) {
			// Reject blank checks
			if (!kr.check.trim()) {
				throw new Error(`Key result "${kr.sentence}" has a blank check`);
			}

			const krNum = (objCounts[currentObjNum] || 0) + 1;
			objCounts[currentObjNum] = krNum;
			const id = `KR-${currentObjNum}.${krNum}`;

			newContent.push(`- **${id}** ${kr.sentence} — check: \`${kr.check}\``);

			added.push({ id, sentence: kr.sentence, check: kr.check });
		}

		newContent.push("");
		currentObjNum++;
	}

	// Find the "## Approval" line and insert before it
	const lines = doc.split("\n");
	let approvalIndex = -1;
	for (let i = 0; i < lines.length; i++) {
		if (lines[i].startsWith("## Approval")) {
			approvalIndex = i;
			break;
		}
	}

	if (approvalIndex === -1) {
		throw new Error("No ## Approval section found in document");
	}

	// Insert new content before ## Approval
	const result = lines.slice(0, approvalIndex).concat(newContent).concat(lines.slice(approvalIndex)).join("\n");

	return { doc: result, added };
}

/**
 * Draft the first goal serving the first red key result.
 * Returns undefined if all added KRs are green.
 */
export function draftFirstGoal({
	added,
	checkResults,
}: {
	added: KeyResultOutput[];
	checkResults: Record<string, boolean>;
}): FirstGoal | undefined {
	for (const kr of added) {
		const isGreen = checkResults[kr.id];
		if (isGreen === false) {
			return {
				outcome: kr.sentence,
				done_check: { commands: [kr.check] },
				serves: kr.id,
			};
		}
	}
	return undefined;
}

export interface PlanInstructions {
	offered: boolean;
	notice?: string;
	instructions: string;
}

/**
 * Glue for /plan: KR status (unknown = red) + handoff text -> notice and agent instructions.
 */
export function buildPlanInstructions({
	doc,
	handoffText,
	green = {},
}: {
	doc: string;
	handoffText?: string;
	green?: Record<string, boolean>;
}): PlanInstructions {
	const krs = parseKeyResults(doc).map((kr) => ({ id: kr.id, green: green[kr.id] === true }));
	const offered = offerReplan(krs);
	const notice = offered ? "All key results are green: a replan is offered." : undefined;
	const instructions =
		replanPrompt({ doc, handoff: readHandoff(handoffText) }) +
		"\n\nWrite proposed objectives and key results into docs/explanation/end-state-evolution.md " +
		"with proposeRoadmap semantics (inserted before ## Approval, KRs numbered after existing ones, no blank checks). " +
		"Do NOT touch the Approved line; the human approves. " +
		"Then call goal_propose with draftFirstGoal's result for the first red new KR.";
	return { offered, notice, instructions };
}

/** Run KR checks (green only on exit 0) and build the plan instructions from the result. */
export async function planWithStatus({
	doc,
	handoffText,
	run = runCheck,
}: {
	doc: string;
	handoffText?: string;
	run?: typeof runCheck;
}): Promise<PlanInstructions & { red: string[] }> {
	const checks = await krStatus(doc, run);
	const green = Object.fromEntries(checks.map((c) => [c.id, c.exit === 0]));
	const red = checks.filter((c) => c.exit !== 0).map((c) => c.id);
	return { ...buildPlanInstructions({ doc, handoffText, green }), red };
}
