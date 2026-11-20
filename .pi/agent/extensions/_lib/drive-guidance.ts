// AGENT_CONTEXT: per-agent time-box and turn cap for /drive sub-agent runs; a hit limit must yield a receipt line.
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
