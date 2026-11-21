// AGENT_CONTEXT: per-agent time-box and turn cap for /drive sub-agent runs; a hit limit must yield a receipt line.
import { createHash } from "node:crypto";
export type Limits = { timeoutMs: number; maxTurns: number };

const MIN = 60_000;
const TABLE: Record<string, Limits> = {
  "lean-worker": { timeoutMs: 15 * MIN, maxTurns: 40 },
  "spec-steward": { timeoutMs: 10 * MIN, maxTurns: 30 },
  "bart-verifier": { timeoutMs: 10 * MIN, maxTurns: 30 },
};
const FALLBACK: Limits = { timeoutMs: 10 * MIN, maxTurns: 30 };

export function launchLimits(agent: string): Limits {
  return { ...(Object.hasOwn(TABLE, agent) ? TABLE[agent] : FALLBACK) };
}

export function limitReceipt(agent: string, limits: Limits, hit: "timeout" | "turns", elapsedMs: number): string {
  return hit === "timeout"
    ? `timed out: ${agent} exceeded ${limits.timeoutMs}ms limit after ${elapsedMs}ms`
    : `turn cap: ${agent} exceeded ${limits.maxTurns} turns limit after ${elapsedMs}ms`;
}

export const VERIFY_SCHEDULE: readonly { when: string; who: string; what: string }[] = [
	{ when: "every commit", who: "drive_gate (mechanical)", what: "gate each commit, solo work included" },
	{ when: "every gate warn and every key result closed", who: "executing Verifier, different model", what: "review before the next hop" },
	{ when: "arrival", who: "replay + Verifier", what: "replay with gate coverage; Verifier over the leg" },
	{ when: "every stop", who: "human", what: "findings logged" },
];

/** Short stable fingerprint of the rules text: sha256, first 12 hex chars. */
export function rulesHash(text: string): string {
	return createHash("sha256").update(text).digest("hex").slice(0, 12);
}

export interface HopArgs { kr: string; check: string; road?: string; rules: string; lastSentHash?: string; compacted?: boolean }

/** Full rules plus the hop on a first hop, a changed rules file or after a compaction; otherwise only a short hop line. */
export function hopMessage(a: HopArgs): string {
	const hash = rulesHash(a.rules);
	const line = `/n: drive ${a.kr} — check: \`${a.check}\` · rules: drive-rules@${hash}`;
	if (a.lastSentHash === hash && !a.compacted) return line;
	return `${a.rules.trim()}\n\n${line}${a.road ? ` · road: ${a.road}` : ""}`;
}

export interface WorkSize { files: number; lines: number; toolCalls: number; contextPct: number; parallel: boolean; risky: boolean }

/** Self only for small, serial, safe work while context is cheap; everything else goes to a Builder. */
export function chooseExecutor(w: WorkSize): "self" | "delegate" {
	const small = w.files <= 2 && w.lines <= 20 && w.toolCalls <= 5 && w.contextPct < 30;
	return small && !w.parallel && !w.risky ? "self" : "delegate";
}

/** Work the driver does itself is gated by drive_gate exactly like a Builder's (see drive-rules.md). */
export const SELF_WORK_IS_GATED = true;
