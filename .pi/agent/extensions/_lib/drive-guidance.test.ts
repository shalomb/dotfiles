import { test, expect } from "bun:test";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launchLimits, limitReceipt } from "./drive-guidance";

const dir = join(import.meta.dir, "../../agents");

test("time-box: known and unknown agents get finite positive limits", () => {
  for (const a of ["lean-worker", "spec-steward", "bart-verifier", "other"]) {
    const l = launchLimits(a);
    expect(Number.isFinite(l.timeoutMs) && l.timeoutMs > 0).toBe(true);
    expect(Number.isFinite(l.maxTurns) && l.maxTurns > 0).toBe(true);
  }
});

test("time-box: every profile declares limits matching launchLimits", () => {
  const files = readdirSync(dir).filter((f) => f.endsWith(".md"));
  expect(files.length).toBeGreaterThan(0);
  for (const f of files) {
    const fm = readFileSync(join(dir, f), "utf8").split("---")[1] ?? "";
    const t = fm.match(/^timeoutMs:\s*(\d+)\s*$/m);
    const n = fm.match(/^maxTurns:\s*(\d+)\s*$/m);
    const l = launchLimits(f.replace(/\.md$/, ""));
    expect(Number(t?.[1])).toBe(l.timeoutMs);
    expect(Number(n?.[1])).toBe(l.maxTurns);
  }
});

test("time-box: limitReceipt names agent and limit with prefix", () => {
  const l = launchLimits("lean-worker");
  const a = limitReceipt("lean-worker", l, "timeout", 900000);
  const b = limitReceipt("lean-worker", l, "turns", 5000);
  expect(a.startsWith("timed out:")).toBe(true);
  expect(a).toContain("lean-worker");
  expect(a).toContain(String(l.timeoutMs));
  expect(b.startsWith("turn cap:")).toBe(true);
  expect(b).toContain("lean-worker");
  expect(b).toContain(String(l.maxTurns));
});

// ---- @KR-2.3 one rules file, sent only when needed ----
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { hopMessage, rulesHash } from "./drive-guidance";
import { driveGoal, lockGoal, proposeFromAgent, startGoal, type Deps } from "./goal-flow.ts";
import type { Exec } from "./goal-io.ts";

const rulesPath = join(import.meta.dir, "../../drive-rules.md");
const nPath = join(import.meta.dir, "../../../prompts/n.md");
const rulesText = () => readFileSync(rulesPath, "utf8");
const hardStops = () => {
  const sec = rulesText().split(/^## Hard stops\s*$/m)[1]?.split(/^## /m)[0] ?? "";
  return sec.split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2).replaceAll("`", "").trim());
};

async function primingText(): Promise<string> {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "driverules-")));
  const store = realpathSync(mkdtempSync(join(tmpdir(), "driverules-store-")));
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "driverules-tmp-")));
  const g = (...a: string[]) => execFileSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a], { encoding: "utf8" }).trim();
  g("init", "-q", "-b", "main");
  writeFileSync(join(root, "a.txt"), "x\n");
  g("add", "a.txt");
  g("commit", "-q", "-m", "init");
  g("checkout", "-q", "-b", "feat/export");
  const exec: Exec = (cmd, args, o) =>
    new Promise((res) => execFile(cmd, args, { cwd: o?.cwd, timeout: o?.timeout }, (e: any, stdout, stderr) => res({ code: e ? (typeof e.code === "number" ? e.code : 1) : 0, stdout, stderr })));
  const told: string[] = [];
  const answers = [true];
  const d = (): Deps => ({
    exec, store, root, branch: "feat/export", head: g("rev-parse", "--short", "HEAD"),
    now: () => new Date("2026-11-01T10:00:00Z"), tmpParent: tmp,
    ui: { notify: () => {}, confirm: async () => answers.shift() ?? false, select: async (_t, o) => o[0], input: async () => undefined },
    tellAgent: (m) => told.push(m),
  });
  await startGoal(d(), "Users can export CSV");
  await proposeFromAgent(d(), { doneCheck: { kind: "command", commands: ["test -f export.csv"] }, scopeAnchors: ["src/"] });
  await lockGoal(d());
  told.length = 0;
  await driveGoal(d(), "");
  for (const x of [root, store, tmp]) rmSync(x, { recursive: true, force: true });
  return told[0] ?? "";
}

test("@KR-2.3 rules file starts with '# Drive rules' and stays under 3 KB", () => {
  expect(rulesText().startsWith("# Drive rules")).toBe(true);
  expect(Buffer.byteLength(rulesText())).toBeLessThan(3072);
});

test("@KR-2.3 rulesHash is 12 hex chars and changes with the text", () => {
  expect(rulesHash("a")).toMatch(/^[0-9a-f]{12}$/);
  expect(rulesHash("a")).not.toBe(rulesHash("b"));
});

test("@KR-2.3 hopMessage sends the full rules on first hop, changed rules, or compaction", () => {
  const rules = "# Drive rules\nbe good";
  const base = { kr: "KR-2.3", check: "bun test x", rules };
  for (const extra of [{}, { lastSentHash: "000000000000" }, { lastSentHash: rulesHash(rules), compacted: true }]) {
    const m = hopMessage({ ...base, ...extra });
    expect(m).toContain(rules);
    expect(m).toContain("KR-2.3");
    expect(m).toContain("bun test x");
  }
});

test("@KR-2.3 hopMessage sends only a short hop line when the rules are unchanged", () => {
  const rules = "# Drive rules\nbe good";
  const h = rulesHash(rules);
  const m = hopMessage({ kr: "KR-2.3", check: "bun test x", rules, lastSentHash: h });
  expect(m).toBe(`/n: drive KR-2.3 — check: \`bun test x\` · rules: drive-rules@${h}`);
  expect(m.length).toBeLessThan(300);
  expect(m).not.toContain("be good");
});

test("@KR-2.3 every hard stop in drive-rules.md appears in the /drive priming", async () => {
  const stops = hardStops();
  expect(stops.length).toBeGreaterThanOrEqual(6);
  const priming = (await primingText()).replaceAll("`", "");
  for (const s of stops) expect(priming).toContain(s);
  expect(priming).toContain(rulesText().trim().replaceAll("`", ""));
});

test("@KR-2.3 n.md is short, points at drive-rules.md and repeats no hard stop", () => {
  const n = readFileSync(nPath, "utf8");
  expect(Buffer.byteLength(n)).toBeLessThan(1200);
  expect(n).toContain("drive-rules.md");
  for (const s of hardStops()) expect(n).not.toContain(s);
});

// ---- @KR-2.4 executor rule: self or delegate, by measured size and context ----
import { SELF_WORK_IS_GATED, chooseExecutor } from "./drive-guidance";
const small = { files: 2, lines: 20, toolCalls: 5, contextPct: 29, parallel: false, risky: false };

test("@KR-2.4 executor: work at every boundary value stays with the driver", () => {
  expect(chooseExecutor(small)).toBe("self");
  expect(chooseExecutor({ ...small, files: 0, lines: 0, toolCalls: 0, contextPct: 0 })).toBe("self");
});

test("@KR-2.4 executor: each threshold flips to delegate just past its boundary", () => {
  expect(chooseExecutor({ ...small, files: 3 })).toBe("delegate");
  expect(chooseExecutor({ ...small, lines: 21 })).toBe("delegate");
  expect(chooseExecutor({ ...small, toolCalls: 6 })).toBe("delegate");
  expect(chooseExecutor({ ...small, contextPct: 30 })).toBe("delegate");
  expect(chooseExecutor({ ...small, parallel: true })).toBe("delegate");
  expect(chooseExecutor({ ...small, risky: true })).toBe("delegate");
});

test("@KR-2.4 executor: self-done work is gated and drive-rules.md says drive_gate runs on it", () => {
  expect(SELF_WORK_IS_GATED).toBe(true);
  const r = rulesText();
  expect(r).toMatch(/Self-done work is gated exactly like a Builder's/);
  expect(r).toMatch(/self-done work, runs `drive_gate`/);
  expect(r).toContain("SELF_WORK_IS_GATED");
});
