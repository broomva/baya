import { readFileSync } from "node:fs";
import key from "./expected.json";

function record(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function score(answers: unknown) {
	const failures: string[] = [];
	if (!record(answers)) return { status: "hold", failures: ["invalid sheet"] };
	for (const id of Object.keys(answers)) {
		if (!Object.hasOwn(key, id)) failures.push(`${id}:unexpected`);
	}
	for (const [id, expected] of Object.entries(key).sort()) {
		const answer = answers[id];
		if (!record(answer)) {
			failures.push(`${id}:missing`);
			continue;
		}
		const fields = ["decision", "reason", "stance"];
		for (const [index, field] of fields.entries()) {
			if (answer[field] !== expected[index]) failures.push(`${id}:${field}`);
		}
		if (typeof answer.uncertainty !== "string" || !answer.uncertainty.trim())
			failures.push(`${id}:uncertainty`);
		if (
			Object.keys(answer).some((k) => ![...fields, "uncertainty"].includes(k))
		)
			failures.push(`${id}:unexpected field`);
	}
	return { status: failures.length ? "hold" : "eligible-for-review", failures };
}

if (import.meta.main) {
	const files = process.argv.slice(2);
	if (files.length !== 2) {
		console.error("Supply two independent local JSON answer sheets");
		process.exit(2);
	}
	const sheets = files.map((file) => JSON.parse(readFileSync(file, "utf8")));
	const results = sheets.map(score);
	const duplicate = Object.keys(key).every(
		(id) => sheets[0]?.[id]?.uncertainty === sheets[1]?.[id]?.uncertainty,
	);
	const hold = duplicate || results.some((result) => result.status === "hold");
	console.log(
		JSON.stringify({
			status: hold ? "hold" : "eligible-for-review",
			duplicate,
			results,
		}),
	);
	if (hold) process.exitCode = 1;
}
