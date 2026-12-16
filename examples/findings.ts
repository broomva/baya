import { lineage } from "../evaluation/lineage/replay";
import { type Definition, type Evidence, FindingGraph } from "../src/findings";
import { type Access, RunLedger } from "../src/observations";
import hours from "./hours.json";
import { access, study } from "./study";

const inputs: Record<string, Evidence> = {};
const grants: Record<string, Access> = {};
const ledger = new RunLedger();
function record(
	id: string,
	source: string,
	day: number,
	window: { hits: number; total: number },
	revision = "v1",
) {
	const grant = { ...access, revisions: { [source]: revision } };
	grants[id] = grant;
	inputs[id] = {
		receipt: ledger.run(
			`${id}-${revision}`,
			{
				...study,
				question: "Which items mention library opening hours?",
				anchor: `2025-01-0${day}T00:00:00Z`,
				sources: [{ source, revision }],
				observation: {
					kind: "observed",
					count: window.hits,
					denominator: window.total,
				},
			},
			grant,
		),
	};
}

for (const name of ["news", "bulletins"] as const) {
	record(`${name}.before`, name, 1, hours[name].before);
	record(`${name}.after`, name, 2, hours[name].after);
}
const daily = [1, 1, 7, 7].map((hits, i) => {
	const id = `daily-${i + 1}`;
	record(id, "calendar", i + 1, { hits, total: 10 });
	return id;
});
const receipt = lineage.receipts[1];
inputs.accounts = {
	receipt,
	rows: lineage.report.rows.filter((row) =>
		lineage.report.holdout.families.includes(row.account.family),
	),
};
grants.accounts = {
	allowed: true,
	scope: receipt.study.scope,
	now: receipt.checkedAt,
	expiresAt: receipt.expiresAt,
	revisions: Object.fromEntries(
		receipt.study.sources.map((s) => [s.source, s.revision]),
	),
};

const definitions: Definition[] = [
	...Object.keys(inputs).map((id) => ({
		id,
		operator: "input/v1" as const,
		parents: [],
	})),
	{
		id: "contrast",
		operator: "contrast/v1",
		parents: [
			"news.before",
			"news.after",
			"bulletins.before",
			"bulletins.after",
		],
	},
	{
		id: "daily",
		operator: "discovery/v1",
		parents: daily,
		plan: { start: "2025-01-01", end: "2025-01-04", thresholdPP: 40 },
	},
	{
		id: "summary",
		operator: "bundle/v1",
		parents: ["contrast", "daily", "accounts"],
	},
];
const graph = new FindingGraph(definitions);
const first = graph.run(inputs, grants);
for (const id of ["contrast", "daily", "summary"])
	graph.review(id, first.findings[id].version, "accepted", grants);
const previousGrants = structuredClone(grants);
record("news.after", "news", 2, { hits: 15, total: 50 }, "v2");
const corrected = graph.run(inputs, grants);
const duplicate = graph.run(inputs, grants);
console.log(
	JSON.stringify({
		original: graph.read(first.findings.contrast.version, previousGrants),
		corrected: corrected.findings.contrast,
		recomputed: corrected.recomputed,
		invalidated: corrected.invalidated,
		sibling: corrected.findings.daily,
		summary: corrected.findings.summary,
		duplicate: {
			recomputed: duplicate.recomputed,
			invalidated: duplicate.invalidated,
		},
	}),
);
