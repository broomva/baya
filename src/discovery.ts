import { type Access, RunLedger, type RunReceipt } from "./observations";
import { points, subtract } from "./rates";

export type DatedEvent = {
	id: string;
	day: string;
	label: string;
	source: string;
	revision: string;
};
type Group = { day: string; events: DatedEvent[] };
export type Plan = { start: string; end: string; thresholdPP: number };
const DAY = 86400000;
function timestamp(day: string) {
	const value = Date.parse(day);
	if (
		typeof day !== "string" ||
		day.length !== 10 ||
		!Number.isFinite(value) ||
		new Date(value).toISOString() !== `${day}T00:00:00.000Z`
	)
		throw new Error("Expected a UTC calendar date");
	return value;
}
function compare(a: string, b: string) {
	return a < b ? -1 : a > b ? 1 : 0;
}

export function groupEvents(events: DatedEvent[]): Group[] {
	const ids = new Set<string>();
	const days = new Map<string, DatedEvent[]>();
	for (const event of events) {
		timestamp(event.day);
		if (
			[event.id, event.label, event.source, event.revision].some(
				(s) => typeof s !== "string" || !s.trim(),
			) ||
			ids.has(event.id)
		)
			throw new Error("Invalid or duplicate event");
		ids.add(event.id);
		const bucket = days.get(event.day) ?? [];
		bucket.push({ ...event });
		days.set(event.day, bucket);
	}
	return [...days]
		.sort(([a], [b]) => compare(a, b))
		.map(([day, events]) => ({
			day,
			events: events.sort((a, b) => compare(a.id, b.id)),
		}));
}

type Reference = Pick<RunReceipt, "operation" | "digest"> & { day: string };
type Sample = Reference & { count: number; denominator: number };
type Signal = { day: string; changePP: number; support: Sample[] };
type Gap =
	| { day: string; kind: "absent" }
	| (Reference & { kind: "missing" | "partial" | "simulated" | "restricted" });
type Design = Omit<
	RunReceipt["study"],
	"anchor" | "capturedAt" | "observation"
>;
export type Discovery = {
	design: Design | null;
	status: "estimated" | "withheld";
	plan: Plan;
	gaps: Gap[];
	breaks: Signal[];
	uncertainty: string;
};

function pooled(a: Sample, b: Sample) {
	return {
		numerator: BigInt(a.count) + BigInt(b.count),
		denominator: BigInt(a.denominator) + BigInt(b.denominator),
	};
}

// This branch sees rates and dates only. The first day after each split names it.
export function discover(
	receipts: RunReceipt[],
	plan: Plan,
	access: Access,
): Discovery {
	const start = timestamp(plan.start),
		end = timestamp(plan.end);
	if (
		end - start < 3 * DAY ||
		!Number.isFinite(plan.thresholdPP) ||
		plan.thresholdPP <= 0 ||
		plan.thresholdPP > 100
	)
		throw new Error("Need four days and a positive threshold up to 100 points");
	const ledger = new RunLedger();
	const byDay = new Map<string, RunReceipt>();
	let pinned: Design | null = null;
	let signature: string | undefined;
	for (const row of receipts) {
		const verified = ledger.run(row.operation, row.study, access);
		if (verified.digest !== row.digest)
			throw new Error("Receipt digest mismatch");
		const {
			anchor,
			capturedAt: _,
			observation: __,
			...design
		} = verified.study;
		const day = anchor.slice(0, 10),
			at = timestamp(day);
		if (at < start || at > end || byDay.has(day))
			throw new Error("Duplicate or out-of-range day");
		const key = JSON.stringify(design);
		if (signature !== undefined && signature !== key)
			throw new Error("Inconsistent series design");
		pinned ??= design;
		signature = key;
		byDay.set(day, verified);
	}
	const gaps: Gap[] = [];
	const samples: Sample[] = [];
	for (let at = start; at <= end; at += DAY) {
		const day = new Date(at).toISOString().slice(0, 10);
		const row = byDay.get(day);
		if (!row) {
			gaps.push({ day, kind: "absent" });
			continue;
		}
		const ref = { day, operation: row.operation, digest: row.digest };
		const obs = row.study.observation;
		if (obs.kind === "observed")
			samples.push({ ...ref, count: obs.count, denominator: obs.denominator });
		else gaps.push({ ...ref, kind: obs.kind });
	}
	if (gaps.length)
		return {
			status: "withheld",
			plan: { ...plan },
			design: pinned,
			gaps,
			breaks: [],
			uncertainty: "Incomplete daily coverage. No split estimated.",
		};
	const breaks: Signal[] = [];
	for (let i = 2; i <= samples.length - 2; i++) {
		const support = samples.slice(i - 2, i + 2);
		const [a, b, c, d] = support;
		const changePP = points(subtract(pooled(c, d), pooled(a, b)));
		if (Math.abs(changePP) >= plan.thresholdPP)
			breaks.push({ day: c.day, changePP, support });
	}
	return {
		status: "estimated",
		plan: { ...plan },
		design: pinned,
		gaps,
		breaks,
		uncertainty:
			"Descriptive two-day pooled contrasts. Adjacent splits overlap. No significance or causal claim.",
	};
}

type Candidate = {
	kind: "matched" | "event-only" | "break-only";
	group: Group | null;
	signal: Signal | null;
	offsetDays: number | null;
};

export function align(
	groups: Group[],
	discovery: Discovery,
	toleranceDays: number,
) {
	if (!Number.isSafeInteger(toleranceDays) || toleranceDays < 0)
		throw new Error("Expected a nonnegative whole-day tolerance");
	const rows: Candidate[] = [];
	const matched = new Set<Group>();
	for (const signal of discovery.breaks) {
		let paired = false;
		for (const group of groups) {
			const offsetDays = (timestamp(signal.day) - timestamp(group.day)) / DAY;
			if (Math.abs(offsetDays) > toleranceDays) continue;
			rows.push({ kind: "matched", group, signal, offsetDays });
			matched.add(group);
			paired = true;
		}
		if (!paired)
			rows.push({ kind: "break-only", signal, group: null, offsetDays: null });
	}
	for (const group of groups)
		if (!matched.has(group))
			rows.push({ kind: "event-only", signal: null, group, offsetDays: null });
	const tier = { matched: 0, "break-only": 1, "event-only": 2 };
	rows.sort(
		(a, b) =>
			tier[a.kind] - tier[b.kind] ||
			Math.abs(b.signal?.changePP ?? 0) - Math.abs(a.signal?.changePP ?? 0) ||
			Math.abs(a.offsetDays ?? 0) - Math.abs(b.offsetDays ?? 0) ||
			compare(a.signal?.day ?? "", b.signal?.day ?? "") ||
			compare(a.group?.day ?? "", b.group?.day ?? ""),
	);
	return {
		toleranceDays,
		discovery,
		rationale:
			"Matched pairs first, then unmatched breaks, then unmatched events. Sort by absolute change descending, absolute lag ascending, then break and event date. Lag is break day minus event day. Proximity does not establish cause.",
		candidates: rows.map((row, i) => ({ rank: i + 1, ...row })),
	};
}
