import { expect, test } from "bun:test";
import cases from "../evaluation/cases.json";
import key from "../evaluation/expected.json";
import { score } from "../evaluation/score";

const correct = () =>
	Object.fromEntries(
		Object.entries(key).map(([id, [decision, reason, stance]]) => [
			id,
			{ decision, reason, stance, uncertainty: "Synthetic control only" },
		]),
	);

test("every case has an expected answer and the gate never releases", () => {
	expect(cases.map((c) => c.id).sort()).toEqual(Object.keys(key).sort());
	expect(score(correct())).toEqual({
		status: "eligible-for-review",
		failures: [],
	});
});

test("a complete but exposed window cannot pass as eligible", () => {
	const answers = correct();
	answers["02"].decision = "compare";
	answers["06"].reason = "eligible";
	expect(score(answers).failures).toEqual(["02:decision", "06:reason"]);
});

test("quotation, endorsement and uncertainty are distinct", () => {
	const answers = correct();
	answers["05"].stance = "endorsement";
	answers["07"].stance = "quotation";
	answers["03"].decision = "compare";
	answers["08"].uncertainty = " ";
	expect(score(answers)).toEqual({
		status: "hold",
		failures: ["03:decision", "05:stance", "07:stance", "08:uncertainty"],
	});
});

test("unanswered, malformed and extra cases fail closed", () => {
	const answers = correct();
	delete answers["01"];
	expect(score({ ...answers, "99": {} }).status).toBe("hold");
	for (const invalid of [null, [], {}, 42, { ...correct(), "01": null }])
		expect(score(invalid).status).toBe("hold");
});

test("replay both reviewed sheets in Bun and independently in Python", async () => {
	for (const file of ["first", "second"]) {
		const sheet = await Bun.file(`evaluation/${file}.json`).json();
		expect(score(sheet).failures).toEqual([]);
	}
	const result = Bun.spawnSync(["python3", "-I", "evaluation/verify.py"]);
	expect(result.stderr.toString()).toBe("");
	expect(result.exitCode).toBe(0);
});

test("a single assessment or a duplicate pair cannot pass the CLI", () => {
	const run = (...files: string[]) =>
		Bun.spawnSync([process.execPath, "evaluation/score.ts", ...files]);
	const first = "evaluation/first.json";
	expect(run(first).exitCode).toBe(2);
	expect(run(first, first).exitCode).toBe(1);
	expect(run(first, "evaluation/second.json").exitCode).toBe(0);
});
