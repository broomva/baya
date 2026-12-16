import { expect, test } from "bun:test";
import { access, study } from "../examples/study";
import {
	align,
	type DatedEvent,
	discover,
	groupEvents,
} from "../src/discovery";
import { type Observation, RunLedger } from "../src/observations";

const plan = { start: "2025-01-01", end: "2025-01-09", thresholdPP: 40 };
const day = (n: number) => `2025-01-${String(n).padStart(2, "0")}`;
function series(counts = [1, 1, 1, 7, 7, 7, 2, 2, 2]) {
	const ledger = new RunLedger();
	return counts.map((count, i) =>
		ledger.run(
			`sample-${i}`,
			{
				...study,
				anchor: `${day(i + 1)}T00:00:00Z`,
				observation: { kind: "observed", count, denominator: 10 },
			},
			access,
		),
	);
}
function event(id: string, n: number): DatedEvent {
	return {
		id,
		day: day(n),
		source: "calendar",
		revision: "r1",
		label: "Opening",
	};
}
test("detect persistent steps from shuffled receipts alone, with dated provenance", () => {
	const found = discover(series().reverse(), plan, access);
	expect(found.status).toBe("estimated");
	expect(found.breaks.map((b) => [b.day, b.changePP])).toEqual([
		[day(4), 60],
		[day(7), -50],
	]);
	expect(found.breaks[0].support.map((s) => s.operation)).toEqual([
		"sample-1",
		"sample-2",
		"sample-3",
		"sample-4",
	]);
	expect(found.breaks[0].support[0].digest).toBe(series()[1].digest);
	expect(discover(series(Array(9).fill(0)), plan, access).breaks).toEqual([]);
	expect(
		discover(series(), { ...plan, thresholdPP: 60 }, access).breaks,
	).toHaveLength(1);
});

test("even edge gaps withhold the entire estimate and retain unmatched events", () => {
	for (const index of [0, 4, 8]) {
		const found = discover(
			series().filter((_, i) => i !== index),
			plan,
			access,
		);
		expect(found.status).toBe("withheld");
		expect(found.gaps).toEqual([{ day: day(index + 1), kind: "absent" }]);
		expect(found.breaks).toEqual([]);
		expect(
			align(groupEvents([event("a", 4)]), found, 2).candidates[0].kind,
		).toBe("event-only");
	}
	const unavailable: Observation[] = [
		{ kind: "restricted" },
		{ kind: "missing" },
		{ kind: "partial", count: 0, denominator: 3, expected: 10 },
		{ kind: "simulated", count: 0, denominator: 10 },
	];
	for (const observation of unavailable) {
		const rows = series();
		rows[3] = new RunLedger().run(
			"gap",
			{ ...rows[3].study, observation },
			access,
		);
		const result = discover(rows, plan, access);
		expect(result.breaks).toEqual([]);
		expect(result.gaps[0]).toMatchObject({
			kind: observation.kind,
			day: day(4),
			operation: "gap",
		});
	}
});

test("group independently, join inclusively and preserve both unmatched sides", () => {
	const groups = groupEvents([event("c", 9), event("b", 3), event("a", 3)]);
	expect(groups[0].events.map((e) => e.id)).toEqual(["a", "b"]);
	const found = discover(series(), plan, access);
	const result = align(groups, found, 1);
	expect(result.candidates.map((c) => [c.rank, c.kind, c.offsetDays])).toEqual([
		[1, "matched", 1],
		[2, "break-only", null],
		[3, "event-only", null],
	]);
	expect(result.candidates[0].group?.events[0].revision).toBe("r1");
	expect(result.candidates[1].signal?.day).toBe(day(7));
	expect(result.candidates[2].group?.day).toBe(day(9));
	expect(align(groups, found, 0).candidates).toHaveLength(4);
	expect(
		align(groups, found, 4).candidates.filter((c) => c.kind === "matched"),
	).toHaveLength(3);
	expect(
		align(groupEvents([event("a", 3), event("b", 4)]), found, 1).candidates.map(
			(c) => c.offsetDays,
		),
	).toEqual([0, 1, null]);
	expect(align(groupEvents([event("changed", 5)]), found, 1).discovery).toEqual(
		found,
	);
});

test("reject ambiguous inputs and stale access", () => {
	const rows = series();
	for (const tolerance of [-1, 0.5, Infinity])
		expect(() => align([], discover(rows, plan, access), tolerance)).toThrow();
	expect(() => groupEvents([event("x", 1), event("x", 2)])).toThrow();
	expect(() =>
		groupEvents([{ ...event("x", 1), day: "2025-02-30" }]),
	).toThrow();
	expect(() => discover([...rows, rows[0]], plan, access)).toThrow();
	expect(() => discover(rows, plan, { ...access, allowed: false })).toThrow();
	expect(() => discover(rows, { ...plan, thresholdPP: 0 }, access)).toThrow();
	expect(() => discover(rows, { ...plan, end: day(3) }, access)).toThrow();
	const mixed = series();
	mixed[0] = new RunLedger().run(
		"other",
		{ ...mixed[0].study, protocol: "other" },
		access,
	);
	expect(() => discover(mixed, plan, access)).toThrow();
	rows[0].study.observation = { kind: "observed", count: 9, denominator: 10 };
	expect(() => discover(rows, plan, access)).toThrow();
});

test("pool unequal denominators and expose the pinned source revisions", () => {
	const ledger = new RunLedger();
	const rows = [
		[0, 1],
		[2, 9],
		[8, 9],
		[0, 1],
	].map(([count, denominator], i) =>
		ledger.run(
			day(i + 1),
			{
				...study,
				anchor: `${day(i + 1)}T00:00:00Z`,
				observation: { kind: "observed", count, denominator },
			},
			access,
		),
	);
	const result = discover(rows, { ...plan, end: day(4) }, access);
	expect(result.breaks[0].changePP).toBe(60);
	expect(result.design?.sources).toEqual(study.sources);
	expect(
		align(groupEvents([event("future", 4)]), result, 1).candidates[0]
			.offsetDays,
	).toBe(-1);
	expect(() =>
		discover([], { ...plan, end: "+010000-01-01" }, access),
	).toThrow();
});

test("synthetic flow prints all three candidate kinds and the withheld control", () => {
	const run = Bun.spawnSync([process.execPath, "examples/discovery.ts"]);
	expect(run.exitCode).toBe(0);
	const result = JSON.parse(run.stdout.toString());
	expect(
		result.report.candidates.map((row: { kind: string }) => row.kind),
	).toEqual(["matched", "break-only", "event-only"]);
	expect(result.control.status).toBe("withheld");
	expect(result.control.breaks).toEqual([]);
});
