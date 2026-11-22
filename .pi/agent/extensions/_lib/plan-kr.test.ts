// Run: bun test ./.pi/agent/extensions/_lib/plan-kr.test.ts
import { expect, test } from "bun:test";
import { keyResultsHash, krStatus, parseKeyResults, runCheck } from "./plan-kr.ts";

const MD = "- **KR-1.1** one — check: `true`\n```\n- **KR-9.9** fenced — check: `x`\n```\n- **KR-1.2** two — check: `false`\n";

test("parses key results and skips fenced ones", () => {
	expect(parseKeyResults(MD).map((k) => k.id)).toEqual(["KR-1.1", "KR-1.2"]);
});
test("the hash is 16 hex chars and changes with a key-result line", () => {
	expect(keyResultsHash(MD)).toMatch(/^[0-9a-f]{16}$/);
	expect(keyResultsHash(MD.replace("one", "uno"))).not.toBe(keyResultsHash(MD));
});
test("krStatus maps exit codes via the injected runner; runCheck runs bash", async () => {
	expect(await krStatus(MD, async (c) => ({ exit: c === "true" ? 0 : 1, out: "" }))).toEqual([{ id: "KR-1.1", exit: 0 }, { id: "KR-1.2", exit: 1 }]);
	expect((await runCheck("exit 3")).exit).toBe(3);
});
