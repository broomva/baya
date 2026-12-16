import { expect, test } from "bun:test";
import { access, study } from "../examples/study";
import {
	type Access,
	type Observation,
	RunLedger,
	type Study,
	uniqueDocuments,
} from "../src/observations";

test("two anchors retried twice each produce exactly two receipts", () => {
	const ledger = new RunLedger();
	const digests = new Set<string>();
	for (const anchor of ["2025-01-01T00:00:00Z", "2025-01-02T00:00:00Z"]) {
		const input = { ...study, anchor };
		const first = ledger.run(anchor, input, access);
		digests.add(first.digest);
		expect(first.study).toEqual(input);
		for (let i = 0; i < 2; i++) {
			const retry = {
				...input,
				exclusions: [...input.exclusions].reverse(),
				parameters: { limit: 50, language: "en" },
			};
			expect(ledger.run(anchor, retry, access)).toEqual(first);
		}
	}
	expect(digests.size).toBe(2);
	expect(ledger.size).toBe(2);
});

test("a receipt is a snapshot and the operation cannot be rebound", () => {
	const ledger = new RunLedger();
	const data = structuredClone(study);
	const result = ledger.run("one", data, access);
	const original = structuredClone(result);
	result.study.question = "mutated";
	data.exclusions.push("changed");
	expect(ledger.run("one", study, access)).toEqual(original);
	for (const patch of [
		data,
		{ question: "other?" },
		{ protocol: "v2" },
		{ anchor: "2025-01-02T00:00:00Z" },
		{ parameters: { limit: 49 } },
		{ observation: { ...study.observation, count: 1 } },
	]) {
		expect(() =>
			ledger.run("one", { ...study, ...patch } as Study, access),
		).toThrow("conflict");
	}
	expect(ledger.size).toBe(1);
});

test("coverage never grants permission, including on cache hits", () => {
	const ledger = new RunLedger();
	for (const id of ["new", "retry"]) {
		if (id === "retry") ledger.run(id, study, access);
		for (const patch of [
			{ scope: "unknown" },
			{ scope: null },
			{ allowed: false },
			{ expiresAt: access.now },
			{ now: "2026-01-01T00:00:00Z" },
			{ now: "invalid" },
			{ revisions: {} },
			{ revisions: { archive: "v2" } },
		] as Partial<Access>[]) {
			expect(() => ledger.run(id, study, { ...access, ...patch })).toThrow();
		}
	}
	expect(ledger.size).toBe(1);
});

test("distinct observation states survive JSON without imputing missing counts", () => {
	const ledger = new RunLedger();
	const states: Observation[] = [
		{ kind: "missing" },
		{ kind: "restricted" },
		{ kind: "simulated", count: 0, denominator: 50 },
		{ kind: "partial", count: 0, denominator: 8, expected: 50 },
		{ kind: "observed", count: 0, denominator: 50 },
	];
	for (const observation of states) {
		const result = ledger.run(
			observation.kind,
			{ ...study, observation },
			access,
		);
		const copy = JSON.parse(JSON.stringify(result));
		expect(copy.study.observation).toEqual(observation);
		expect(uniqueDocuments(copy.study)).toBe(
			observation.kind === "observed" ? 0 : undefined,
		);
	}
});

test("only identified document measurements support unique counts", () => {
	for (const patch of [
		{ identity: null },
		{ unit: "unknown" },
		{ unit: "mention" },
	] as const) {
		expect(uniqueDocuments({ ...study, ...patch })).toBeUndefined();
	}
	expect(
		uniqueDocuments({
			...study,
			observation: { kind: "observed", count: 3, denominator: 4 },
		}),
	).toBe(3);
});

test("reject malformed inputs and conflicting revisions before recording", () => {
	const ledger = new RunLedger();
	for (const patch of [
		{ question: " " },
		{ scope: "" },
		{ protocol: "" },
		{ anchor: "2025-02-30T00:00:00Z" },
		{ capturedAt: "2025-03-01T00:00:00Z" },
		{ sources: [] },
		{ sources: [...study.sources, { source: "archive", revision: "v2" }] },
		{ parameters: { limit: NaN } },
		{ unit: "bogus" },
		{ identity: " " },
		{ observation: { kind: "missing", count: 0 } },
		{ observation: { kind: "partial", count: 1, denominator: 3, expected: 3 } },
		{ observation: { kind: "observed", count: 3, denominator: 2 } },
		{ observation: { kind: "observed", count: 1.5, denominator: 2 } },
	]) {
		expect(() =>
			ledger.run("one", { ...study, ...patch } as Study, access),
		).toThrow();
	}
	expect(ledger.size).toBe(0);
});

test("pin revisions and exclusions, normalize source order, reject expired subsecond grants", () => {
	const ledger = new RunLedger();
	const input = {
		...study,
		sources: [...study.sources, { source: "index", revision: "b" }],
	};
	const grant = { ...access, revisions: { archive: "v1", index: "b" } };
	const first = ledger.run("one", input, grant);
	expect(
		ledger.run(
			"one",
			{ ...input, sources: [...input.sources].reverse() },
			{ ...grant, now: "2025-02-02T00:00:00Z" },
		),
	).toEqual(first);
	expect(() =>
		ledger.run("one", input, { ...grant, now: "2025-02-10T00:00:00.001Z" }),
	).toThrow();
	expect(() => ledger.run("one", { ...input, exclusions: [] }, grant)).toThrow(
		"conflict",
	);
	expect(() =>
		ledger.run(
			"one",
			{
				...input,
				sources: [{ source: "archive", revision: "v2" }, input.sources[1]],
			},
			{ ...grant, revisions: { ...grant.revisions, archive: "v2" } },
		),
	).toThrow("conflict");
	expect(() =>
		ledger.run(
			"other",
			{ ...study, scope: "unknown" },
			{ ...access, scope: "unknown" },
		),
	).toThrow();
});
