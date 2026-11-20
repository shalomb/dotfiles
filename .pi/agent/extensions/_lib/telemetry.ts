// AGENT_CONTEXT: log each hop (key result, moved, tokens, ms) to trajectories.jsonl and summarize the log per key result.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface HopInput { kr: string; moved: boolean; tokens: number; ms: number; at: string; interventions?: number }
export interface HopEvent extends HopInput { event: "hop" }
export type Summary = Record<string, { hops: number; moved: number; tokens: number; ms: number; interventions: number }>;

const cost = (n: number) => Number.isFinite(n) && n >= 0;

export function hopEvent(i: HopInput): HopEvent {
	if (!/^KR-\d+\.\d+$/.test(i.kr)) throw new Error(`bad key result: ${i.kr}`);
	if (!cost(i.tokens) || !cost(i.ms)) throw new Error("tokens and ms must be finite and >= 0");
	const ev: HopEvent = { event: "hop", kr: i.kr, moved: i.moved, tokens: i.tokens, ms: i.ms, at: i.at };
	if (i.interventions !== undefined) ev.interventions = count(i.interventions);
	return ev;
}

const count = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);

const logPath = (store: string) => join(store, "trajectories.jsonl");

export function logHop(store: string, ev: HopEvent): void {
	mkdirSync(store, { recursive: true });
	appendFileSync(logPath(store), `${JSON.stringify(ev)}\n`);
}

export function readHops(store: string): HopEvent[] {
	const p = logPath(store);
	if (!existsSync(p)) return [];
	const out: HopEvent[] = [];
	for (const line of readFileSync(p, "utf8").split("\n")) {
		try {
			const v = JSON.parse(line);
			if (v && v.event === "hop") out.push(v);
		} catch {}
	}
	return out;
}

export function summarize(evs: HopEvent[]): Summary {
	const s: Summary = {};
	for (const e of evs) {
		const r = (s[e.kr] ??= { hops: 0, moved: 0, tokens: 0, ms: 0, interventions: 0 });
		r.hops++;
		if (e.moved) r.moved++;
		r.tokens += e.tokens;
		r.ms += e.ms;
		r.interventions += count(e.interventions);
	}
	return s;
}

type Row = Summary[string];
const tok = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const dur = (ms: number) => {
	const t = Math.round(ms / 1000);
	const m = Math.floor(t / 60);
	return m ? `${m}m${String(t % 60).padStart(2, "0")}s` : `${t}s`;
};
const line = (id: string, r: Row) =>
	`${id}  hops ${r.hops}  moved ${r.moved}  tokens ${tok(r.tokens)}  time ${dur(r.ms)}  interventions ${r.interventions}`;

export function stopReport(summary: Summary): string {
	const ids = Object.keys(summary).sort();
	if (!ids.length) return "no hops logged";
	const total: Row = { hops: 0, moved: 0, tokens: 0, ms: 0, interventions: 0 };
	for (const id of ids) for (const k of Object.keys(total) as (keyof Row)[]) total[k] += summary[id][k];
	return [...ids.map((id) => line(id, summary[id])), line("total", total)].join("\n");
}

if (import.meta.main) {
	const store = process.argv[2];
	if (!store) {
		console.error("usage: bun telemetry.ts <store>");
		process.exit(2);
	}
	console.log(stopReport(summarize(readHops(store))));
}
