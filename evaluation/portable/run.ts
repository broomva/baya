import { createHash } from "node:crypto";
import hours from "../../examples/hours.json";
import { type Access, RunLedger } from "../../src/observations";
import { replay } from "../../src/replay";
import flow from "./flow.json";

const ledger = new RunLedger();
function run(step: (typeof flow.steps)[number], grant: Access) {
	const data = structuredClone(hours);
	data.news.after.hits = step.hits;
	const receipt = ledger.run(
		step.operation,
		{
			question: "Which news items mention opening hours after the anchor?",
			protocol: flow.protocol,
			scope: "synthetic",
			sources: [{ source: "notices", revision: "r1" }],
			anchor: step.anchor,
			capturedAt: "2025-02-01T00:00:00Z",
			parameters: {
				contrast: createHash("sha256")
					.update(JSON.stringify(data))
					.digest("hex"),
			},
			exclusions: ["duplicates"],
			unit: "document",
			identity: "one item ID",
			observation: {
				kind: "observed",
				count: step.hits,
				denominator: data.news.after.total,
			},
		},
		grant,
	);
	const result = replay(data);
	if (result.status !== "compared") throw new Error("Incomplete fixture");
	return {
		receipt,
		result,
		prose: `After subtracting the bulletin change, news coverage changed by ${result.differencePP > 0 ? "+" : ""}${result.differencePP} percentage points. The counts cannot establish cause.`,
	};
}

if (process.argv[2] === "step") {
	const { step, grant } = await Bun.stdin.json();
	console.log(JSON.stringify(run(step, grant)));
} else {
	const results = new Map();
	for (const step of flow.steps)
		for (let i = 0; i < 2; i++) {
			const value = run(step, flow.grant);
			results.set(value.receipt.operation, value);
		}
	console.log(JSON.stringify([...results.values()]));
}
