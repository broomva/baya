import { expect, test } from "bun:test";
import calibration from "../evaluation/lineage/calibration.json";
import { evaluate } from "../evaluation/lineage/evaluate";
import holdout from "../evaluation/lineage/holdout.json";
import model from "../evaluation/lineage/model.json";
import reference from "../evaluation/lineage/reference.json";

const run = (review = structuredClone(model)) =>
	evaluate(calibration, holdout, model, review);

test("reserve one whole family and retain revision-bound spans", () => {
	const report = run([...reference, ...model.slice(5)]);
	expect(report.calibration.denominator).toBe(4);
	expect(report.holdout.denominator).toBe(3);
	expect(report.holdout.families).toEqual(["club"]);
	expect(report.holdout.contested).toEqual(["club"]);
	expect(report.holdout.support).toEqual([]);
	expect(report.calibration.support).toEqual(["board"]);
	expect(report.origin).toBeNull();
	expect(report.rows).toHaveLength(9);
	for (const { account, model, reviewer } of report.rows) {
		for (const answer of [model, reviewer]) {
			expect(account.text.slice(answer.start, answer.end)).toBe(answer.quote);
			expect(answer.revision).toBe(account.revision);
		}
	}
});

test("keep dissent and measure both axes without overwriting model judgments", () => {
	const reviewer = structuredClone(model);
	reviewer[8].stance = "oppose";
	const report = run(reviewer);
	expect(report.holdout.disagreements).toEqual({
		stance: 1,
		origin: 0,
		either: 1,
	});
	expect(report.holdout.rate).toBe(1 / 3);
	expect(report.calibration.rate).toBe(0);
	expect(report.rows[8].model.stance).toBe("unclear");
	expect(report.rows[8].reviewer.stance).toBe("oppose");
	expect(report.rows[8].dissent).toBe(true);
	expect(model[8].stance).toBe("unclear");
});

test("even agreement on a purported origin cannot replace evidence", () => {
	const a = structuredClone(model) as Array<
		Omit<(typeof model)[number], "origin"> & { origin: string | null }
	>;
	a[0].origin = "Board";
	const disputed = evaluate(calibration, holdout, a, model);
	expect(disputed.calibration.disagreements.origin).toBe(1);
	expect(disputed.origin).toBeNull();
	expect(evaluate(calibration, holdout, a, a).origin).toBeNull();
});

test("a chain of copies adds no independent support or denominator", () => {
	const copy = { ...calibration[1], source: "extra", parent: "reprint" };
	const answers = [...model, { ...model[1], source: "extra" }];
	const result = evaluate([...calibration, copy], holdout, answers, answers);
	expect(result.calibration).toEqual(run().calibration);
	expect(result.rows).toHaveLength(10);
});

test("reject cross-split leakage, false copies, orphans and cyclic edges", () => {
	for (const patch of [
		{ family: "club" },
		{ source: "notice" },
		{ parent: "absent" },
		{ parent: "reprint" },
		{ text: "Different" },
		{ relation: "variant" },
		{ relation: "root", parent: null, family: "new" },
	]) {
		const altered = structuredClone(calibration);
		Object.assign(altered[1], patch);
		expect(() => evaluate(altered, holdout, model, model)).toThrow();
	}
	expect(() =>
		evaluate([...calibration, holdout[0]], holdout.slice(1), model, model),
	).toThrow();
});

test("reject ambiguous or stale citations, missing and duplicate labels", () => {
	for (const patch of [
		{ revision: "old" },
		{ quote: "" },
		{ quote: "never said" },
		{ quote: "e" },
		{ reason: " " },
		{ stance: "maybe" },
		{ source: "reprint" },
	]) {
		const answers = structuredClone(model);
		Object.assign(answers[0], patch);
		expect(() => run(answers)).toThrow();
	}
	expect(() => run(model.slice(1))).toThrow();
	expect(() => run([...model, model[0]])).toThrow();
});

test("only supplied creation records can establish origin, conflicts abstain", () => {
	const roots = structuredClone(calibration);
	roots[0].text += " Creation record: author A.";
	roots[1].text = roots[0].text;
	roots[3].text += " Creation record: author B.";
	const first = {
		source: "notice",
		revision: "1",
		author: "A",
		quote: "Creation record: author A.",
	};
	const second = {
		source: "letter",
		revision: "1",
		author: "B",
		quote: "Creation record: author B.",
	};
	expect(evaluate(roots, holdout, model, model, [first]).origin).toBe("A");
	expect(
		evaluate(roots, holdout, model, model, [first, second]).origin,
	).toBeNull();
	for (const patch of [
		{ source: "reprint" },
		{ revision: "2" },
		{ quote: "absent" },
	]) {
		expect(() =>
			evaluate(roots, holdout, model, model, [{ ...first, ...patch }]),
		).toThrow();
	}
});

test("a dissenting copy stays visible but never votes", () => {
	const reviewer = structuredClone(model);
	reviewer[1].stance = "oppose";
	const report = run(reviewer);
	expect(report.rows[1].dissent).toBe(true);
	expect(report.calibration).toEqual(run().calibration);
});

test("replay produces stable receipts for each split without mixing copies into disagreement", () => {
	const run = () =>
		Bun.spawnSync([process.execPath, "evaluation/lineage/replay.ts"]);
	const first = run(),
		second = run();
	expect(first.exitCode).toBe(0);
	expect(second.exitCode).toBe(0);
	expect(first.stdout).toEqual(second.stdout);
	const { report, receipts } = JSON.parse(first.stdout.toString());
	expect(report.rubric).toBe("interpretation/v1");
	expect(report.origin).toBeNull();
	expect(receipts).toHaveLength(2);
	for (const [i, split] of ["calibration", "holdout"].entries()) {
		const receipt = receipts[i];
		expect(receipt.operation).toBe(split);
		expect(receipt.study.exclusions).toEqual(i ? ["mirror"] : ["reprint"]);
		expect(receipt.study.observation).toEqual({
			kind: "observed",
			count: report[split].disagreements.either,
			denominator: i ? 3 : 4,
		});
		expect(receipt.digest).toMatch(/^[0-9a-f]{64}$/);
	}
});

test("the recorded run preserves divergent accounts despite label agreement", async () => {
	const reviewer = await Bun.file("evaluation/lineage/reviewer.json").json();
	const report = evaluate(calibration, holdout, model, reviewer);
	expect(report.calibration.disagreements).toEqual({
		stance: 0,
		origin: 0,
		either: 0,
	});
	expect(report.holdout.disagreements).toEqual({
		stance: 0,
		origin: 0,
		either: 0,
	});
	expect(report.holdout.contested).toEqual(["club"]);
	expect(report.holdout.support).toEqual([]);
	expect(report.calibration.support).toEqual(["board"]);
	expect(
		report.rows.every(
			(row) => row.model.origin === null && row.reviewer.origin === null,
		),
	).toBe(true);
	expect(
		report.rows.some((row) => row.model.quote !== row.reviewer.quote),
	).toBe(true);
});
