import { test, expect } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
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
