import { expect, test } from "bun:test";
import { scenario } from "../examples/inventory";
import {
	advance,
	begin,
	type Candidate,
	inspect,
	type Page,
	type Step,
} from "../src/inventory";

for (const topic of ["museum", "river"] as const) {
	test(`${topic} keeps a mirror out of independent support`, () => {
		const { registry, grant, steps } = scenario(topic);
		let state = begin(registry, grant);
		for (const step of steps) state = advance(state, step, grant);
		const { rows, windows } = inspect(state, grant);
		expect(rows[0].receipt.study.observation).toEqual({
			kind: "observed",
			count: topic === "museum" ? 0 : 1,
			denominator: 1,
		});
		expect(windows[0].families).toEqual(["desk", "field"]);
		expect(windows[0].decision).toBe(
			topic === "museum" ? "negative" : "positive",
		);
		expect(windows[1].decision).toBe("withhold");
		expect(rows.filter((r) => r.status === "restricted")).toHaveLength(1);
	});
}

function setup() {
	const { registry, grant, steps } = scenario("museum");
	const first = steps[0];
	if (first.response.kind !== "page") throw Error();
	const candidate = first.response.items[0];
	if (!candidate.record || !candidate.review) throw Error();
	const item = {
		...candidate,
		record: candidate.record,
		review: candidate.review,
	};
	const step = (
		operation: string,
		response: Page,
		cursor: string | null = null,
	): Step => ({ ...first, operation, cursor, response });
	const page = (
		operation: string,
		items: Candidate[],
		next: string | null = null,
		cursor: string | null = null,
	) => step(operation, { kind: "page", items, next }, cursor);
	return {
		registry,
		grant,
		steps,
		first,
		item,
		step,
		page,
		start: () => begin(registry, grant),
	};
}

test("checkpoint restart is idempotent and grants are live", () => {
	const { registry, grant, first, start } = setup();
	const saved = advance(start(), first, grant);
	const copy = JSON.parse(JSON.stringify(saved));
	expect(advance(copy, first, grant)).toEqual(saved);
	expect(inspect(copy, grant).remaining).toBe(registry.budget.requests - 1);
	expect(() => advance(copy, { ...first, window: 1 }, grant)).toThrow(
		"conflict",
	);
	for (const bad of [
		{ allowed: false },
		{ scope: "unknown" },
		{ now: grant.expiresAt },
		{ revisions: {} },
	]) {
		expect(() => advance(copy, first, { ...grant, ...bad })).toThrow();
		expect(() => inspect(copy, { ...grant, ...bad })).toThrow();
	}
	copy.events.length = 0;
	expect(() => inspect(copy, grant)).toThrow("Checkpoint");
});

test("candidate-only and malformed successful responses stay local to the item", () => {
	const { grant, steps, start, item, step, page } = setup();
	for (const invalid of [
		{ id: "wrong", revision: 8 },
		{ author: "other" },
		{ published: "bad" },
		{ published: "2031-04-13T00:00:00Z" },
		{ body: " " },
		{ metric: { at: grant.expiresAt, value: 4 } },
	]) {
		const bad = advance(
			start(),
			page("bad", [{ ...item, record: { ...item.record, ...invalid } }]),
			grant,
		);
		const row = inspect(bad, grant).rows[0];
		expect(row.status).toBe("gap");
		expect(row.entries).toHaveLength(0);
		expect(row.retryable).toEqual(["notice"]);
		const other = advance(bad, steps[1], grant);
		const fixed = advance(other, step("fix", { kind: "item", item }), grant);
		expect(inspect(fixed, grant).rows[0].status).toBe("complete");
		expect(inspect(fixed, grant).rows[0].samples).toHaveLength(2);
	}
	const a = advance(start(), page("hit", [{ id: item.id }]), grant);
	const retry = step("retry", { kind: "item", item: { id: item.id } });
	const b = advance(a, retry, grant);
	expect(inspect(b, grant).rows[0].retryable).toEqual([]);
	expect(() => advance(b, { ...retry, operation: "again" }, grant)).toThrow(
		"retryable",
	);
	expect(
		inspect(
			advance(
				start(),
				page("only", [{ id: item.id, record: item.record }]),
				grant,
			),
			grant,
		).rows[0].status,
	).toBe("unreviewed");
});

test("provider cooldown spans sources but unrelated routes proceed", () => {
	const { start, grant, steps, step } = setup();
	const until = "2031-04-16T00:00:00Z";
	const paused = advance(
		start(),
		step("slow", { kind: "backoff", until }),
		grant,
	);
	expect(inspect(paused, grant).backoff).toEqual({ index: until });
	expect(() => advance(paused, steps[1], grant)).toThrow("backoff");
	const resumed = advance(paused, steps[2], grant);
	expect(inspect(resumed, grant).windows[0].decision).toBe("withhold");
	expect(
		advance(resumed, steps[1], { ...grant, now: until }).events,
	).toHaveLength(3);
});

test("transient retry then fallback resets the cursor, keeping raw observations", () => {
	const { start, grant, item, step, page } = setup();
	let state = advance(start(), page("first", [item], "A"), grant);
	for (const op of ["r1", "r2"])
		state = advance(state, step(op, { kind: "unavailable" }, "A"), grant);
	expect(inspect(state, grant).rows[0]).toMatchObject({
		route: "archive",
		cursor: null,
		status: "pending",
	});
	const fallback = { ...page("archive", [item]), route: "archive" };
	expect(() => advance(state, { ...fallback, cursor: "A" }, grant)).toThrow(
		"Stale",
	);
	const row = inspect(advance(state, fallback, grant), grant).rows[0];
	expect(row.samples.length).toBe(2);
	expect(row.entries.length).toBe(1);
});

test("cursor loops and non-adjacent repeated content never imply exhaustion", () => {
	const { grant, item, start, page } = setup();
	const other = {
		...item,
		id: "second",
		record: { ...item.record, id: "second", body: `Other ${item.record.body}` },
	};
	const a = advance(start(), page("one", [item], "A"), grant);
	const b = advance(a, page("two", [other], "B", "A"), grant);
	for (const [next, status] of [
		["A", "cycle"],
		["B", "cycle"],
		["C", "repeated"],
		[null, "repeated"],
	] as const) {
		const end = advance(b, page("three", [item], next, "B"), grant);
		expect(inspect(end, grant).rows[0].status).toBe(status);
		expect(inspect(end, grant).rows[0].receipt.study.observation.kind).toBe(
			"missing",
		);
	}
	expect(() => advance(a, page("stale", []), grant)).toThrow();
});

test("snapshots, revisions, direct parents and thread context are distinct", () => {
	const { grant, item, start, page, registry } = setup();
	const child = (id: string, parent?: string) => ({
		id,
		record: {
			...item.record,
			id,
			body: `${id} ${item.record.body}`,
			thread: "notice",
			parent,
		},
	});
	const changed = {
		...item,
		record: {
			...item.record,
			revision: 2,
			body: `Revision ${item.record.body}`,
		},
	};
	const metric = {
		...item,
		record: { ...item.record, metric: { at: grant.now, value: 8 } },
	};
	registry.budget.itemsPerPage = 6;
	const rows = [
		item,
		metric,
		changed,
		child("a", "notice"),
		child("b"),
		child("c", "absent"),
	];
	const { entries, samples } = inspect(
		advance(start(), page("many", rows), grant),
		grant,
	).rows[0];
	expect(samples.map((x) => x.candidate.record?.metric?.value)).toEqual([
		3, 8, 3, 3, 3, 3,
	]);
	expect(entries[0].record.revision).toBe(2);
	expect(entries.map((x) => x.ancestry)).toEqual([
		"unspecified",
		"direct",
		"thread",
		"missing",
	]);
	expect(() =>
		advance(
			start(),
			page("bad", [
				item,
				{
					...item,
					record: { ...item.record, body: `Bad ${item.record.body}` },
				},
			]),
			grant,
		),
	).toThrow("revision");
});

test("closed partitions require manifest agreement and positive denominators", () => {
	const { registry, grant, start, page, item, first, step } = setup();
	for (const [manifest, status] of [
		[null, "gap"],
		[[], "empty"],
		[["missing"], "gap"],
	] as const) {
		registry.sources[0].expected[0] = manifest ? [...manifest] : null;
		const row = inspect(advance(start(), page("empty", []), grant), grant)
			.rows[0];
		expect(row.status).toBe(status);
		expect(row.receipt.study.observation).toEqual({ kind: "missing" });
	}
	registry.sources[0].expected[0] = ["notice", "extra"];
	expect(
		inspect(advance(start(), first, grant), grant).rows[0].receipt.study
			.observation,
	).toEqual({ kind: "partial", count: 0, denominator: 1, expected: 2 });
	registry.sources[0].access = "status";
	expect(() => advance(start(), page("read", [item]), grant)).toThrow(
		"Status only",
	);
	expect(
		inspect(
			advance(start(), step("closed", { kind: "restricted" }), grant),
			grant,
		).rows[0].receipt.study.observation,
	).toEqual({ kind: "restricted" });
});

test("caps stop work independently of transport success", () => {
	const { registry, grant, start, page, item, steps } = setup();
	registry.budget.requests = 1;
	const end = advance(start(), page("one", [item], "more"), grant);
	expect(inspect(end, grant).rows[0].status).toBe("budget");
	expect(() => advance(end, steps[1], grant)).toThrow("budget");
	registry.budget.requests = 10;
	registry.budget.perPartition = 1;
	registry.budget.itemsPerPage = 1;
	expect(() => advance(start(), page("big", [item, item]), grant)).toThrow(
		"Malformed",
	);
	const capped = advance(start(), page("one", [item], "more"), grant);
	expect(inspect(capped, grant).rows[0].status).toBe("budget");
	expect(advance(capped, steps[1], grant).events.length).toBe(2);
});

test("a publication belongs to one partition per source, even with unknown manifests", () => {
	const { registry, grant, steps } = scenario("river");
	for (const s of registry.sources) s.expected[1] = ["notice"];
	expect(() => begin(registry, grant)).toThrow("partition ownership");
	for (const s of registry.sources) s.expected[1] = null;
	const before = advance(begin(registry, grant), steps[0], grant);
	const shifted = structuredClone(steps[0]);
	shifted.operation = "shift";
	shifted.window = 1;
	if (shifted.response.kind !== "page") throw Error();
	const x = shifted.response.items[0].record;
	if (!x) throw Error();
	x.published = "2031-04-13T14:00:00Z";
	expect(() => advance(begin(registry, grant), shifted, grant)).toThrow(
		"partition ownership",
	);
	for (const s of registry.sources) s.expected[0] = null;
	const fresh = begin(registry, grant);
	const one = advance(fresh, steps[0], grant);
	expect(() => advance(one, shifted, grant)).toThrow("partition ownership");
	expect(() =>
		advance(advance(fresh, shifted, grant), steps[0], grant),
	).toThrow("partition ownership");
	expect(before.events).toHaveLength(1);
});

test("same revision snapshots retain review regardless of arrival order", () => {
	const { start, grant, item, page } = setup();
	const snapshot = {
		id: item.id,
		record: { ...item.record, metric: { at: grant.now, value: 7 } },
	};
	for (const items of [
		[item, snapshot],
		[snapshot, item],
	]) {
		const row = inspect(advance(start(), page("read", items), grant), grant)
			.rows[0];
		expect(row.entries[0].review).toEqual(item.review);
		expect(row.entries[0].record.metric?.value).toBe(7);
		expect(row.status).toBe("complete");
	}
	const newer = { ...snapshot, record: { ...snapshot.record, revision: 2 } };
	expect(
		inspect(advance(start(), page("new", [item, newer]), grant), grant).rows[0]
			.status,
	).toBe("unreviewed");
});

test("a failed new revision cannot be cleared by an old record", () => {
	const { grant, start, item, page, step } = setup();
	const broken = { ...item, record: { ...item.record, revision: 2, body: "" } };
	const a = advance(start(), page("fail", [broken]), grant);
	const b = advance(a, step("stale", { kind: "item", item }), grant);
	expect(inspect(b, grant).rows[0].status).toBe("gap");
	const moved = {
		...item,
		record: { ...item.record, revision: 2, published: "2031-04-12T15:00:00Z" },
	};
	expect(() =>
		advance(start(), page("conflict", [item, moved]), grant),
	).toThrow("rebuild");
});

test("independent roots need review for conflicting judgments or identical text", () => {
	const { grant, steps, first, start, item } = setup();
	const a = advance(start(), first, grant);
	const second = steps[1];
	if (second.response.kind !== "page") throw Error();
	const row = second.response.items[0];
	if (!row.record || !row.review) throw Error();
	row.review.supports = true;
	expect(inspect(advance(a, second, grant), grant).windows[0].decision).toBe(
		"review",
	);
	row.review.supports = false;
	row.record.body = item.record.body;
	expect(inspect(advance(a, second, grant), grant).windows[0].decision).toBe(
		"review",
	);
});

test("stdin runner resumes in a fresh process, refuses expired grants without stdout", () => {
	const { registry, grant, first } = setup();
	function run(input: unknown) {
		return Bun.spawnSync([process.execPath, "examples/inventory-step.ts"], {
			stdin: Buffer.from(JSON.stringify(input)),
		});
	}
	expect(run({ registry, checkpoint: null, access: grant }).exitCode).toBe(1);
	const result = run({ registry, access: grant, step: first });
	expect(result.exitCode).toBe(0);
	const { checkpoint } = JSON.parse(result.stdout.toString());
	const repeated = run({ checkpoint, access: grant, step: first });
	expect(repeated.stdout.toString()).toBe(result.stdout.toString());
	const denied = run({
		checkpoint,
		access: { ...grant, now: grant.expiresAt },
	});
	expect(denied.exitCode).toBe(1);
	expect(denied.stdout.length).toBe(0);
});

test("provider refusal during a post-end item retry pauses all sibling routes", () => {
	const { grant, start, page, step, item, steps } = setup();
	const gap = advance(start(), page("end", [{ id: item.id }]), grant);
	const until = "2031-04-16T00:00:00.250Z";
	const wait = step("throttle", { kind: "backoff", until });
	const paused = advance(gap, wait, grant);
	expect(inspect(paused, grant).rows[0]).toMatchObject({
		status: "gap",
		pageEnd: true,
		retryable: [],
	});
	expect(() => advance(paused, steps[1], grant)).toThrow("backoff");
	const next = { ...grant, now: until };
	expect(advance(paused, steps[1], next).events).toHaveLength(3);
	const recovered = advance(
		paused,
		step("finish", { kind: "item", item }),
		next,
	);
	expect(inspect(recovered, next).rows[0].status).toBe("complete");
	expect(() =>
		advance(recovered, { ...wait, operation: "extra" }, next),
	).toThrow("Stopped");
	const restricted = advance(gap, step("deny", { kind: "restricted" }), grant);
	expect(inspect(restricted, grant).rows[0].status).toBe("restricted");
	expect(inspect(restricted, grant).rows[0].pageEnd).toBe(true);
	expect(inspect(restricted, grant).rows[0].retryable).toEqual([]);
	const early = advance(start(), step("deny", { kind: "restricted" }), grant);
	expect(inspect(early, grant).rows[0].pageEnd).toBe(false);
});

test("direct parent cycles fail across a page boundary without changing the checkpoint", () => {
	const { start, grant, item, page } = setup();
	const child = (id: string, parent: string) => ({
		id,
		record: { ...item.record, id, parent, body: `${id} ${item.record.body}` },
	});
	const a = child("a", "b"),
		b = child("b", "c"),
		c = child("c", "a");
	expect(() =>
		advance(start(), page("pair", [a, child("b", "a")]), grant),
	).toThrow("Parent cycle");
	const saved = advance(start(), page("one", [a, b], "next"), grant);
	expect(() => advance(saved, page("two", [c], null, "next"), grant)).toThrow(
		"Parent cycle",
	);
	expect(saved.events).toHaveLength(1);
});

test("equivalent publication instants deduplicate across fallback without losing original dates", () => {
	const { start, grant, item, page, step } = setup();
	const precise = {
		...item,
		record: {
			...item.record,
			published: item.record.published.replace("Z", ".000Z"),
		},
	};
	let state = advance(start(), page("recent", [item], "A"), grant);
	for (const op of ["fail1", "fail2"])
		state = advance(state, step(op, { kind: "unavailable" }, "A"), grant);
	const row = inspect(
		advance(state, { ...page("copy", [precise]), route: "archive" }, grant),
		grant,
	).rows[0];
	expect(row.status).toBe("complete");
	expect(row.samples.map((x) => x.candidate.record?.published)).toEqual([
		item.record.published,
		precise.record.published,
	]);
	expect(row.entries).toHaveLength(1);
});

test("targeted unavailable attempts do not advance or throttle other items", () => {
	const { grant, start, page, step, item } = setup();
	const gap = advance(
		start(),
		page("end", [{ id: item.id }, { id: "other" }]),
		grant,
	);
	const next = advance(
		gap,
		step("miss", { kind: "itemUnavailable", id: item.id }),
		grant,
	);
	const result = inspect(next, grant);
	expect(result.backoff).toEqual({});
	expect(result.rows[0]).toMatchObject({
		retryable: ["other"],
		status: "gap",
		pageEnd: true,
	});
	expect(result.rows[0].samples.at(-1)?.issue).toBe("unavailable");
});

test("numeric source IDs require a revision map before reading or recording anything", () => {
	const { registry, grant, first } = setup();
	registry.sources = [{ ...registry.sources[0], id: "0", revision: "1" }];
	registry.required = ["desk"];
	const good = { ...grant, revisions: { "0": "1" } };
	const state = begin(registry, good);
	const request = { ...first, source: "0" };
	const saved = advance(state, request, good);
	for (const malformed of [["1"], "1", null, Object.create({ "0": "1" })]) {
		const denied = { ...grant, revisions: malformed };
		expect(() => begin(registry, denied)).toThrow("revision grant");
		expect(() => advance(state, request, denied)).toThrow("revision grant");
		expect(() => advance(saved, request, denied)).toThrow("revision grant");
		expect(() => inspect(saved, denied)).toThrow("revision grant");
	}
});

test("unresolved revisions remain in samples but never count as partial coverage or parents", () => {
	const { registry, grant, start, item, page, step } = setup();
	registry.sources[0].expected[0] = ["notice", "extra"];
	const broken = { ...item, record: { ...item.record, revision: 2, body: "" } };
	const child = {
		...item,
		id: "extra",
		record: { ...item.record, id: "extra", parent: "notice" },
	};
	for (const items of [
		[broken, item],
		[item, broken],
	]) {
		const saved = advance(start(), page("gap", items), grant);
		const row = inspect(saved, grant).rows[0];
		expect(row.receipt.study.observation).toEqual({ kind: "missing" });
		expect(row.entries).toHaveLength(0);
		expect(row.status).toBe("gap");
		expect(row.samples).toHaveLength(2);
		const mixed = advance(start(), page("mixed", [...items, child]), grant);
		const current = inspect(mixed, grant).rows[0];
		expect(current.receipt.study.observation).toEqual({
			kind: "partial",
			count: 0,
			denominator: 1,
			expected: 2,
		});
		expect(current.entries[0].ancestry).toBe("missing");
		const replacement = { ...item, record: { ...item.record, revision: 2 } };
		const repaired = advance(
			mixed,
			step("repair", { kind: "item", item: replacement }),
			grant,
		);
		expect(
			inspect(repaired, grant).rows[0].entries.find((e) => e.id === "extra")
				?.ancestry,
		).toBe("direct");
		expect(inspect(repaired, grant).rows[0].receipt.study.observation).toEqual({
			kind: "observed",
			count: 0,
			denominator: 2,
		});
	}
});

test("an empty terminal page after a sparse start closes a reconciled frame", () => {
	const { start, page, item, grant } = setup();
	const a = advance(start(), page("empty", [], "A"), grant);
	const b = advance(a, page("data", [item], "B", "A"), grant);
	const c = advance(b, page("end", [], null, "B"), grant);
	expect(inspect(c, grant).rows[0].status).toBe("complete");
});

test("an invalid metric date is distinct from a publication date failure", () => {
	const { start, grant, page, item } = setup();
	const bad = {
		...item,
		record: { ...item.record, metric: { at: "bad", value: 1 } },
	};
	expect(
		inspect(advance(start(), page("bad", [bad]), grant), grant).rows[0]
			.samples[0].issue,
	).toBe("metric");
});

test("a repeated phrase within one root does not add a family or imply a cross-root copy", () => {
	const { registry, start, grant, item, page, steps } = setup();
	registry.sources[0].expected[0] = ["notice", "extra"];
	const extra = {
		...item,
		id: "extra",
		record: { ...item.record, id: "extra" },
	};
	const state = advance(start(), page("two", [item, extra]), grant);
	expect(
		inspect(advance(state, steps[1], grant), grant).windows[0],
	).toMatchObject({ families: ["desk", "field"], decision: "negative" });
});

test("revision resolution ignores arrival order and unrelated failed records", () => {
	const { start, grant, item, page } = setup();
	const verified = { ...item, record: { ...item.record, revision: 2 } };
	for (const failed of [
		{ id: item.id },
		{ ...item, record: { ...item.record, body: "" } },
		{ ...item, record: { ...item.record, author: "other", revision: 9 } },
		{ ...item, record: { ...item.record, id: "other", revision: 9 } },
	]) {
		for (const items of [
			[verified, failed],
			[failed, verified],
		]) {
			const row = inspect(advance(start(), page("read", items), grant), grant)
				.rows[0];
			expect(row.status).toBe("complete");
			expect(row.entries[0].record.revision).toBe(2);
			expect(row.samples).toHaveLength(2);
			expect(row.retryable).toEqual([]);
		}
	}
});

test("distinct IDs with identical text can fill a manifest across pages", () => {
	const { registry, start, grant, item, page } = setup();
	registry.sources[0].expected[0] = ["notice", "extra"];
	const extra = {
		...item,
		id: "extra",
		record: { ...item.record, id: "extra" },
	};
	const first = advance(start(), page("first", [item], "A"), grant);
	const second = advance(first, page("second", [extra], null, "A"), grant);
	expect(inspect(second, grant).rows[0].status).toBe("complete");
});

test("the maximum relevant revision decides retry eligibility", () => {
	const { start, grant, item, page, step } = setup();
	const good = { ...item, record: { ...item.record, revision: 2 } };
	for (const revision of [2, 3]) {
		const failed = { ...item, record: { ...item.record, revision, body: "" } };
		for (const items of [
			[good, failed],
			[failed, good],
		]) {
			const state = advance(start(), page("records", items), grant);
			const row = inspect(state, grant).rows[0];
			expect(row.status).toBe(revision === 2 ? "complete" : "gap");
			expect(row.retryable).toEqual(revision === 2 ? [] : [item.id]);
			expect(row.entries.length).toBe(revision === 2 ? 1 : 0);
			if (revision === 3) {
				const fixed = advance(
					state,
					step("retry", {
						kind: "item",
						item: { ...item, record: { ...item.record, revision } },
					}),
					grant,
				);
				expect(inspect(fixed, grant).rows[0].status).toBe("complete");
			}
		}
	}
	const a = advance(start(), page("first", [item], "A"), grant);
	const refresh = {
		...item,
		record: { ...item.record, metric: { at: grant.now, value: 8 } },
	};
	const b = advance(a, page("second", [refresh], null, "A"), grant);
	expect(inspect(b, grant).rows[0].status).toBe("repeated");
});

test("malformed manifest and extra status payload cannot enter the journal", () => {
	const { start, registry, grant, step } = setup();
	registry.sources[0].access = "status";
	const bad = {
		...step("closed", { kind: "restricted" }),
		items: [{ id: "notice" }],
	};
	expect(() => advance(start(), bad, grant)).toThrow("Unexpected step field");
	registry.sources[0].expected = new Array(registry.windows.length);
	expect(start).toThrow("manifest");
});

test("duplicate counts cannot turn a repeated page into evidence of exhaustion", () => {
	const { start, page, grant, item } = setup();
	for (const [a, b] of [
		[[item], [item, item]],
		[[item, item], [item]],
	]) {
		const first = advance(start(), page("one", a, "A"), grant);
		const end = advance(first, page("two", b, null, "A"), grant);
		const { rows, windows } = inspect(end, grant);
		const row = rows[0];
		expect(row.pageEnd).toBe(false);
		expect(row.entries).toHaveLength(1);
		expect(windows[0].decision).toBe("withhold");
		expect(row.samples).toHaveLength(3);
		expect(row.status).toBe("repeated");
		expect(row.receipt.study.observation.kind).toBe("missing");
	}
});
