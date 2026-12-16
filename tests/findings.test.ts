import { expect, test } from "bun:test";
import { lineage } from "../evaluation/lineage/replay";
import { access, study } from "../examples/study";
import { type Definition, type Evidence, FindingGraph } from "../src/findings";
import { type Observation, RunLedger, type Study } from "../src/observations";

const ids = ["before", "after", "controlBefore", "controlAfter"];
const inputs: Definition[] = ids.map((id) => ({
	id,
	operator: "input/v1",
	parents: [],
}));
const plan: Definition[] = [
	{ id: "summary", operator: "bundle/v1", parents: ["contrast", "sibling"] },
	{ id: "contrast", operator: "contrast/v1", parents: ids },
	{
		id: "sibling",
		operator: "bundle/v1",
		parents: ["controlBefore", "controlAfter"],
	},
	...inputs,
];
function evidence(
	i: number,
	patch: Partial<Study> = {},
	operation = ids[i],
): Evidence {
	const count = [10, 25, 6, 9][i];
	const observation: Observation = {
		kind: "observed",
		count,
		denominator: i < 2 ? 50 : 30,
	};
	const receipt = new RunLedger().run(
		operation,
		{ ...study, anchor: `2025-01-0${i + 1}T00:00:00Z`, observation, ...patch },
		access,
	);
	return { receipt };
}
function sample() {
	return Object.fromEntries(ids.map((id, i) => [id, evidence(i)]));
}
const grants = Object.fromEntries(ids.map((id) => [id, access]));
const correction = () =>
	evidence(
		1,
		{ observation: { kind: "observed", count: 15, denominator: 50 } },
		"after-corrected",
	);

test("correction recomputes only the affected subgraph and retains historical receipts", () => {
	const g = new FindingGraph(plan);
	const rows = sample();
	const initial = g.run(rows, grants);
	expect(initial.findings.contrast.value).toMatchObject({ differencePP: 20 });
	for (const id of ["contrast", "summary", "sibling"])
		g.review(id, initial.findings[id].version, "accepted", grants);
	const reviewed = g.run(rows, grants);
	const prior = structuredClone(reviewed);
	rows.after = correction();
	const changed = g.run(rows, grants);
	expect(changed.findings.contrast.value).toMatchObject({ differencePP: 0 });
	expect(changed.recomputed.sort()).toEqual(["after", "contrast", "summary"]);
	expect(changed.invalidated.sort()).toEqual(["contrast", "summary"]);
	expect(changed.findings.sibling).toEqual(prior.findings.sibling);
	expect(changed.findings.summary.parents[0]).toEqual({
		id: "contrast",
		version: changed.findings.contrast.version,
	});
	expect(changed.findings.summary.review).toBeNull();
	expect(reviewed).toEqual(prior);
	expect(g.read(prior.findings.contrast.version, grants)).toEqual(
		prior.findings.contrast,
	);
	expect(() =>
		g.review("summary", prior.findings.summary.version, "accepted", grants),
	).toThrow();
	const duplicate = g.run(structuredClone(rows), grants);
	expect(duplicate.recomputed).toEqual([]);
	expect(duplicate.invalidated).toEqual([]);
	expect(duplicate.findings).toEqual(changed.findings);
});

test("reject invalid edges, cycles and unsupported operator versions", () => {
	for (const change of [
		{ parents: ["unknown"] },
		{ parents: ["summary"] },
		{ parents: ["sibling", "sibling"] },
		{ operator: "bundle/v2" },
	]) {
		expect(
			() =>
				new FindingGraph([
					{ ...plan[0], ...change } as Definition,
					...plan.slice(1),
				]),
		).toThrow();
	}
	expect(() => new FindingGraph([...plan, plan[0]])).toThrow();
	expect(
		() =>
			new FindingGraph([
				plan[0],
				plan[1],
				{ id: "sibling", operator: "bundle/v1", parents: ["summary"] },
				...inputs,
			]),
	).toThrow(/cycle/i);
	expect(
		() => new FindingGraph([{ ...plan[1], parents: ids.slice(1) }, ...inputs]),
	).toThrow();
});

test("bad revisions or incompatible units cannot partially commit", () => {
	const graph = new FindingGraph(plan);
	const initial = graph.run(sample(), grants);
	for (const patch of [
		{ unit: "mention" },
		{ identity: null },
		{ unit: "unknown" },
		{ protocol: "v2" },
		{ identity: "other" },
	] as const) {
		expect(() =>
			graph.run({ ...sample(), after: evidence(1, patch, "new") }, grants),
		).toThrow();
	}
	const conflict = correction();
	conflict.receipt.operation = "after";
	expect(() => graph.run({ ...sample(), after: conflict }, grants)).toThrow();
	const altered = sample();
	altered.after.receipt.study.question = "tampered";
	expect(() => graph.run(altered, grants)).toThrow();
	expect(graph.run(sample(), grants).findings).toEqual(initial.findings);
});

test("deny duplicate runs, historical reads and reviews after expiry", () => {
	const g = new FindingGraph(plan);
	const rows = sample();
	const initial = g.run(rows, grants);
	const v = initial.findings.summary.version;
	const expired = { ...grants, before: { ...access, now: access.expiresAt } };
	expect(() => g.run(rows, expired)).toThrow();
	expect(() => g.read(v, expired)).toThrow();
	expect(() => g.review("summary", v, "accepted", expired)).toThrow();
	initial.findings.summary.parents.length = 0;
	expect(g.read(v, grants).parents).toHaveLength(2);
	expect(g.read(v, grants).review).toBeNull();
});

test("coverage states propagate without zero imputation", () => {
	const states: Observation[] = [
		{ kind: "missing" },
		{ kind: "restricted" },
		{ kind: "simulated", count: 0, denominator: 50 },
		{ kind: "partial", count: 0, denominator: 4, expected: 50 },
	];
	for (const observation of states) {
		const g = new FindingGraph(plan);
		const output = g.run(
			{ ...sample(), after: evidence(1, { observation }) },
			grants,
		);
		expect(output.findings.contrast.value).toEqual({
			status: "withheld",
			missing: ["news.after"],
		});
		expect(output.findings.summary.gaps).toEqual([
			{ id: "after", kind: observation.kind },
		]);
	}
});

test("discovery retains the missing day and operator parameters affect versions", () => {
	const series = (thresholdPP: number) =>
		new FindingGraph([
			...inputs,
			{
				id: "breaks",
				operator: "discovery/v1",
				parents: ids,
				plan: { start: "2025-01-01", end: "2025-01-05", thresholdPP },
			},
		]);
	const a = series(20).run(sample(), grants).findings.breaks;
	expect(a.value).toMatchObject({
		status: "withheld",
		gaps: [{ day: "2025-01-05", kind: "absent" }],
	});
	expect(a.version).not.toBe(
		series(21).run(sample(), grants).findings.breaks.version,
	);
});

test("lineage keeps both judgments and copy exclusions, rejects edited answers", () => {
	const receipt = lineage.receipts[1];
	const rows = lineage.report.rows.filter(
		(row) => row.account.family === "club",
	);
	const grant = {
		allowed: true,
		now: receipt.checkedAt,
		expiresAt: receipt.expiresAt,
		scope: receipt.study.scope,
		revisions: Object.fromEntries(
			receipt.study.sources.map((s) => [s.source, s.revision]),
		),
	};
	const g = new FindingGraph([
		{ id: "lineage", operator: "input/v1", parents: [] },
		{ id: "summary", operator: "bundle/v1", parents: ["lineage"] },
	]);
	const output = g.run({ lineage: { receipt, rows } }, { lineage: grant });
	expect(output.findings.lineage.value).toMatchObject({
		rows,
		receipt: { study: { exclusions: ["mirror"] } },
	});
	expect(output.findings.summary.value).toMatchObject({
		excluded: [{ id: "lineage", source: "mirror" }],
	});
	const inconsistent = structuredClone(rows);
	inconsistent[0].dissent = !inconsistent[0].dissent;
	for (const bad of [[], inconsistent, rows.slice(1)]) {
		const forged = new RunLedger().run(
			"bad",
			{
				...receipt.study,
				parameters: {
					...receipt.study.parameters,
					rowsDigest: new Bun.CryptoHasher("sha256")
						.update(JSON.stringify(bad))
						.digest("hex"),
				},
			},
			grant,
		);
		expect(() =>
			g.run({ lineage: { receipt: forged, rows: bad } }, { lineage: grant }),
		).toThrow();
	}
	const includedCopy = new RunLedger().run(
		"included-copy",
		{ ...receipt.study, exclusions: [] },
		grant,
	);
	expect(() =>
		g.run({ lineage: { receipt: includedCopy, rows } }, { lineage: grant }),
	).toThrow("Inconsistent interpretation receipt");
	const edited = structuredClone(rows);
	edited[0].reviewer.stance = "oppose";
	expect(() =>
		g.run({ lineage: { receipt, rows: edited } }, { lineage: grant }),
	).toThrow();
	expect(() => g.run({ lineage: { receipt } }, { lineage: grant })).toThrow();
});

test("a new source revision invalidates review even when the number stays unchanged", () => {
	const g = new FindingGraph(plan);
	const input = sample();
	const original = g.run(input, grants);
	const previous = original.findings.contrast;
	g.review("contrast", previous.version, "accepted", grants);
	const fresh = { ...access, revisions: { archive: "v2" } };
	const now = { ...grants, after: fresh };
	input.after = {
		receipt: new RunLedger().run(
			"revision-2",
			{
				...input.after.receipt.study,
				sources: [{ source: "archive", revision: "v2" }],
			},
			fresh,
		),
	};
	const changed = g.run(input, now);
	expect(changed.findings.contrast.value).toEqual(previous.value);
	expect(changed.findings.contrast.version).not.toBe(previous.version);
	expect(changed.invalidated).toEqual(["contrast"]);
	expect(() => g.read(previous.version, now)).toThrow();
	expect(g.read(previous.version, grants).review).toBe("accepted");
	expect(() => g.run(sample(), grants)).toThrow("Superseded");
	expect(g.run(input, now).recomputed).toEqual([]);
});

test("discovery versions are independent of option insertion order", () => {
	const version = (options: {
		start: string;
		end: string;
		thresholdPP: number;
	}) =>
		new FindingGraph([
			...inputs,
			{ id: "trend", parents: ids, operator: "discovery/v1", plan: options },
		]).run(sample(), grants).findings.trend.version;
	const start = "2025-01-01",
		end = "2025-01-04",
		thresholdPP = 10;
	expect(version({ start, end, thresholdPP })).toBe(
		version({ thresholdPP, end, start }),
	);
});

test("a shared ancestor retains dissent once through a diamond", () => {
	const part = lineage.receipts[1];
	const rows = structuredClone(
		lineage.report.rows.filter((row) => row.account.family === "club"),
	);
	rows[0].reviewer.stance = "oppose";
	rows[0].dissent = true;
	const grant = {
		allowed: true,
		now: part.checkedAt,
		expiresAt: part.expiresAt,
		scope: part.study.scope,
		revisions: Object.fromEntries(
			part.study.sources.map((s) => [s.source, s.revision]),
		),
	};
	const receipt = new RunLedger().run(
		"changed-judgment",
		{
			...part.study,
			parameters: {
				...part.study.parameters,
				rowsDigest: new Bun.CryptoHasher("sha256")
					.update(JSON.stringify(rows))
					.digest("hex"),
			},
			observation: { kind: "observed", count: 1, denominator: 3 },
		},
		grant,
	);
	const graph = new FindingGraph([
		{ id: "source", operator: "input/v1", parents: [] },
		{ id: "left", operator: "bundle/v1", parents: ["source"] },
		{ id: "right", operator: "bundle/v1", parents: ["source"] },
		{ id: "root", operator: "bundle/v1", parents: ["left", "right"] },
	]);
	const report = graph.run({ source: { receipt, rows } }, { source: grant });
	expect(report.findings.root.value).toEqual({
		dissent: [{ id: "source", source: "circular" }],
		excluded: [{ id: "source", source: "mirror" }],
	});
});
test("reject invalid receipt times", () => {
	const inputs = sample();
	inputs.before.receipt.checkedAt = "invalid";
	expect(() => new FindingGraph(plan).run(inputs, grants)).toThrow();
});

test("the offline graph demo composes replay, daily discovery and lineage", () => {
	const result = Bun.spawnSync([process.execPath, "examples/findings.ts"]);
	expect(result.exitCode).toBe(0);
	const report = JSON.parse(result.stdout.toString());
	expect(report.original.value.differencePP).toBe(20);
	expect(report.corrected.value.differencePP).toBe(0);
	expect(report.invalidated).toEqual(["contrast", "summary"]);
	expect(report.recomputed).toEqual(["news.after", "contrast", "summary"]);
	expect(report.sibling.review).toBe("accepted");
	expect(report.sibling.value.breaks[0].changePP).toBe(60);
	expect(report.summary.value.excluded).toContainEqual({
		id: "accounts",
		source: "mirror",
	});
	expect(report.duplicate).toEqual({ recomputed: [], invalidated: [] });
});

test("cached discovery checks the series grant against later capture times", () => {
	const graph = () =>
		new FindingGraph([
			...inputs,
			{
				id: "series",
				operator: "discovery/v1",
				parents: ids,
				plan: { start: "2025-01-01", end: "2025-01-04", thresholdPP: 10 },
			},
			{ id: "report", operator: "bundle/v1", parents: ["series"] },
		]);
	const rows = sample();
	rows.before = evidence(0, { capturedAt: "2025-01-01T00:00:00Z" });
	const earlier = {
		...grants,
		before: { ...access, now: "2025-01-02T00:00:00Z" },
	};
	const g = graph();
	const version = g.run(rows, grants).findings.report.version;
	expect(() => graph().run(rows, earlier)).toThrow("time order");
	expect(() => g.run(rows, earlier)).toThrow("time order");
	expect(() => g.read(version, earlier)).toThrow("time order");
	expect(() => g.review("report", version, "accepted", earlier)).toThrow(
		"time order",
	);
	expect(g.run(rows, grants).recomputed).toEqual([]);
});
