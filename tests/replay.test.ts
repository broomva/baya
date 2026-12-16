import { expect, test } from "bun:test";
import fixture from "../examples/hours.json";
import { replay } from "../src/replay";

test("replay, correction and omission leave the original intact", () => {
	const original = replay(fixture);
	expect(original).toEqual({
		status: "compared",
		changesPP: { news: 30, bulletins: 10 },
		differencePP: 20,
	});
	const corrected = structuredClone(fixture);
	corrected.news.after.hits = 15;
	expect(replay(corrected)).toEqual({
		status: "compared",
		changesPP: { news: 10, bulletins: 10 },
		differencePP: 0,
	});
	expect(replay({ ...fixture, news: { before: fixture.news.before } })).toEqual(
		{ status: "withheld", missing: ["news.after"] },
	);
	expect(replay(fixture)).toEqual(original);
});
test("all gaps are reported in a stable order", () => {
	expect(replay({})).toEqual({
		status: "withheld",
		missing: [
			"news.before",
			"news.after",
			"bulletins.before",
			"bulletins.after",
		],
	});
});
test("reject impossible counts, even alongside gaps", () => {
	for (const [hits, total] of [
		[0, 0],
		[11, 10],
		[-1, 10],
		[0.5, 10],
		[0, Infinity],
	]) {
		expect(() => replay({ news: { after: { hits, total } } })).toThrow(
			"news.after",
		);
	}
});
test("CLI emits identical JSON on repeated runs", () => {
	const run = () =>
		Bun.spawnSync([process.execPath, "src/cli.ts", "examples/hours.json"]);
	const a = run();
	expect(a.exitCode).toBe(0);
	expect(a.stdout.toString()).toBe(`${JSON.stringify(replay(fixture))}\n`);
	expect(run().stdout).toEqual(a.stdout);
});

test("portable example prints the three receipts in order", () => {
	const result = Bun.spawnSync([process.execPath, "examples/flow.ts"]);
	expect(result.exitCode).toBe(0);
	expect(
		result.stdout
			.toString()
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line)),
	).toEqual([
		{
			status: "compared",
			changesPP: { news: 30, bulletins: 10 },
			differencePP: 20,
		},
		{
			status: "compared",
			changesPP: { news: 10, bulletins: 10 },
			differencePP: 0,
		},
		{ status: "withheld", missing: ["news.after"] },
	]);
});
test("invalid CLI input produces no receipt", () => {
	const result = Bun.spawnSync([process.execPath, "src/cli.ts", "README.md"]);
	expect(result.exitCode).toBe(1);
	expect(result.stdout.length).toBe(0);
	expect(result.stderr.length).toBeGreaterThan(0);
});
