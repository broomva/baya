import { expect, test } from "bun:test";
import { audit } from "../evaluation/treg/audit";
import { samples } from "../evaluation/treg/samples";

test("five synthetic response shapes reproduce the pilot's gaps", () => {
	const reports = samples.map(([route, body]) => audit(route, body));
	expect(
		reports.map((r) => [
			r.items.length,
			r.items.filter((i) => i.published).length,
			r.partial,
			r.more,
		]),
	).toEqual([
		[10, 10, false, true],
		[12, 12, true, false],
		[5, 5, false, true],
		[20, 20, false, true],
		[20, 0, false, true],
	]);
	expect(reports[0].items.filter((i) => !i.hasText)).toHaveLength(1);
	expect(reports[2].items[0].published).toBe("2030-01-01T00:00:00.000Z");
	expect(reports[3].items[0].published).toBe("2030-01-01T00:00:00.000Z");
	expect(reports[4].items.every((i) => !i.hasText)).toBe(true);
});

test("a partial page can have a cursor and repeated IDs", () => {
	const row = { id: "a", posted: "2030-02-30T00:00:00Z", text: " " };
	const report = audit("facebook", {
		rows: [row, row],
		data: { meta: { partial: true } },
		next_cursor: "next",
	});
	expect(report).toMatchObject({ partial: true, more: true, duplicates: 1 });
	expect(report.items).toHaveLength(2);
	expect(report.items[0]).toEqual({ id: "a", published: null, hasText: false });
});

test("reject error envelopes, invalid IDs and schema drift", () => {
	for (const body of [
		{ error: "rate limited" },
		{ rows: [{ id: 12 }] },
		{ rows: [null] },
		{ rows: [], partial: "false" },
	])
		expect(() => audit("instagram", body)).toThrow();
	expect(() =>
		audit("tiktok", { data: { search_item_list: [{}], has_more: 0 } }),
	).toThrow("Expected object");
	expect(() => audit("tiktok", { data: { search_item_list: [] } })).toThrow(
		"Missing continuation flag",
	);
});

test("continuations must be usable and failed requests are never empty pages", () => {
	expect(() => audit("x", { tweets: [], has_more: true })).toThrow();
	expect(() =>
		audit("x", { error: "429", tweets: [], has_more: false }),
	).toThrow();
	const data = { search_item_list: [], has_more: 1, cursor: -1 };
	expect(() => audit("tiktok", { data })).toThrow();
	expect(() =>
		audit("tiktok", { data: { ...data, has_more: 0, status_code: 42 } }),
	).toThrow();
	expect(audit("tiktok", { data: { ...data, cursor: 0 } }).more).toBe(true);
});
