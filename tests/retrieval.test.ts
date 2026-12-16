import { expect, test } from "bun:test";
import { queries } from "../evaluation/retrieval/cases.json";
import { measure } from "../evaluation/retrieval/measure";
import { modes } from "../evaluation/retrieval/rank";
import { grant, Shelf } from "../evaluation/retrieval/shelf";

test("revoking a leaf denies source, cached results, traversal and citation", () => {
	let current = structuredClone(grant);
	const shelf = new Shelf(() => current);
	const hit = shelf.search(queries.q1, "exact")[0];
	expect(shelf.read(hit.id)).toContain("weekend returns");
	expect(shelf.search(queries.q1, "exact")[0]).toEqual(hit);
	expect(shelf.comparisons).toBe(12);
	expect(shelf.trace().map((x) => x.id)).toContain(hit.id);
	const decision = {
		id: hit.id,
		version: hit.version,
		quote: "weekend returns",
		accepted: true,
	};
	expect(shelf.cite(decision).quote).toBe("weekend returns");
	for (const bad of [
		{ allowed: false },
		{ scope: "other" },
		{ now: grant.expiresAt },
		{ revisions: { ...grant.revisions, [hit.id]: "stale" } },
	]) {
		current = { ...grant, ...bad };
		expect(() => shelf.read(hit.id)).toThrow();
		expect(() => shelf.search(queries.q1, "exact")).toThrow();
		expect(() => shelf.search("uncached", "lexical")).toThrow();
		expect(() => shelf.trace()).toThrow();
		expect(() => shelf.cite(decision)).toThrow();
		if ("revisions" in bad) expect(shelf.read("e2")).toContain("painting");
	}
});

test("a highly similar contradiction supplies no citation", () => {
	const shelf = new Shelf(() => grant);
	const hit = shelf.search(queries.q7, "hybrid")[0];
	expect(hit.id).toBe("f6");
	expect(hit).not.toHaveProperty("citation");
	expect(shelf.read(hit.id)).toContain("prohibits");
	const review = {
		id: hit.id,
		version: hit.version,
		quote: "prohibits",
		accepted: true,
	};
	expect(() => shelf.cite({ ...review, accepted: false })).toThrow();
	expect(() => shelf.cite({ ...review, quote: "allows skating" })).toThrow();
	expect(() => shelf.cite({ ...review, version: "old" })).toThrow();
	expect(() => shelf.cite({ ...review, quote: "" })).toThrow();
	hit.id = "other";
	expect(shelf.search(queries.q7, "hybrid")[0].id).toBe("f6");
});
test("rankers are evaluated against the same blinded judgments", () => {
	for (const mode of modes) {
		const report = measure(mode);
		expect([report.tp, report.fp, report.fn]).toEqual(
			{ exact: [3, 0, 7], lexical: [9, 9, 1], hybrid: [10, 10, 0] }[mode],
		);
		expect(report.scored).toBe(144);
		expect(report.tp + report.fn).toBe(10);
		expect(report.fp).toBe(report.falsePositives.length);
		expect(report.fn).toBe(report.misses.length);
	}
});
