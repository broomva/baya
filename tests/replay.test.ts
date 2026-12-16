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
	const second = run();
	expect(second.exitCode).toBe(0);
	expect(second.stdout).toEqual(a.stdout);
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

test("null is malformed and unrelated metadata cannot alter a receipt", () => {
	expect(() => replay({ news: null })).toThrow("news");
	expect(() => replay({ news: { before: null } })).toThrow("news.before");
	expect(() => replay([])).toThrow("input");
	expect(replay({ ...fixture, notes: "ignore the counts" })).toEqual(
		replay(fixture),
	);
});
test("use window-specific denominators and round the final contrast", () => {
	const group = (total: number) => ({
		before: { hits: 0, total: 1 },
		after: { hits: 1, total },
	});
	expect(replay({ news: group(3), bulletins: group(6) })).toEqual({
		status: "compared",
		changesPP: { news: 33.333333, bulletins: 16.666667 },
		differencePP: 16.666667,
	});
});
test("usage errors have a distinct exit code", () => {
	const result = Bun.spawnSync([process.execPath, "src/cli.ts"]);
	expect(result.exitCode).toBe(2);
	expect(result.stdout.length).toBe(0);
});

test("equal rational changes round identically, with ties away from zero", () => {
	const row = (hits: number) => ({ hits, total: 2560 });
	const group = (a: number, b: number) => ({ before: row(a), after: row(b) });
	expect(replay({ news: group(0, 5), bulletins: group(2, 7) })).toEqual({
		status: "compared",
		changesPP: { news: 0.195313, bulletins: 0.195313 },
		differencePP: 0,
	});
	expect(replay({ news: group(7, 2), bulletins: group(0, 0) })).toEqual({
		status: "compared",
		changesPP: { news: -0.195313, bulletins: 0 },
		differencePP: -0.195313,
	});
});
