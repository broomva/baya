import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { RunLedger } from "../../src/observations";
import { evaluate } from "./evaluate";

const read = (name: string) =>
	readFileSync(new URL(name, import.meta.url), "utf8");
const pins: Record<string, string> = JSON.parse(read("manifest.json"));
const names = [
	"rubric.md",
	"../../.agents/skills/assess-windows/SKILL.md",
	"calibration.json",
	"holdout.json",
	"reference.json",
	"model.json",
	"reviewer.json",
];
const files = new Map<string, string>();
for (const name of names) {
	const text = read(name);
	if (createHash("sha256").update(text).digest("hex") !== pins[name])
		throw new Error(`Changed assessment material: ${name}`);
	files.set(name, text);
}
const load = (name: string) => JSON.parse(files.get(name) ?? "");
const calibration = load("calibration.json");
const holdout = load("holdout.json");
const report = evaluate(
	calibration,
	holdout,
	load("model.json"),
	load("reviewer.json"),
);
const ledger = new RunLedger();
const scope = "synthetic-evaluation";
const anchor = "2025-06-01T00:00:00Z";
const receipts = (["calibration", "holdout"] as const).map((split) => {
	const summary = report[split];
	const selected = report.rows.filter((row) =>
		summary.families.includes(row.account.family),
	);
	const sources = selected.map(({ account: { source, revision } }) => ({
		source,
		revision,
	}));
	return ledger.run(
		split,
		{
			question:
				"How many non-copy accounts differ on narrator stance or attributed origin?",
			protocol: report.rubric,
			scope,
			sources,
			anchor,
			capturedAt: anchor,
			parameters: {
				split,
				rowsDigest: createHash("sha256")
					.update(JSON.stringify(selected))
					.digest("hex"),
				materialDigest: createHash("sha256")
					.update(JSON.stringify(names.map((name) => pins[name])))
					.digest("hex"),
			},
			exclusions: selected
				.filter((row) => row.account.relation === "copy")
				.map((row) => row.account.source),
			unit: "document",
			identity: "one source revision per non-copy account",
			observation: {
				kind: "observed",
				count: summary.disagreements.either,
				denominator: summary.denominator,
			},
		},
		{
			allowed: true,
			scope,
			revisions: Object.fromEntries(sources.map((s) => [s.source, s.revision])),
			now: anchor,
			expiresAt: "2025-06-02T00:00:00Z",
		},
	);
});
export const lineage = { report, receipts };
if (import.meta.main) console.log(JSON.stringify(lineage));
