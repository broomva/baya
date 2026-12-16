import { expect, test } from "bun:test";

test("two independent runners agree after loss of the first acknowledgment", () => {
	const result = Bun.spawnSync([
		"python3",
		"-I",
		"evaluation/portable/verify.py",
	]);
	expect(result.exitCode, result.stderr.toString()).toBe(0);
	expect(JSON.parse(result.stdout.toString())).toMatchObject({
		attempts: 4,
		receipts: 2,
		duplicates: 0,
		differencesPP: [20, 0],
		rejected: ["conflict", "denied", "expired", "revision"],
	});
});
