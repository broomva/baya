import { createHash } from "node:crypto";
import {
	type Access,
	type Observation,
	RunLedger,
	validateRevisionGrant,
} from "./observations";

type Source = {
	id: string;
	revision: string;
	family: string;
	mirrorOf: string | null;
	author: string;
	access: "read" | "status";
	paths: { provider: string; route: string }[];
	// One predeclared identity set per window. null means unknown coverage.
	expected: (string[] | null)[];
};
export type Registry = {
	version: "inventory/v1";
	question: string;
	scope: string;
	required: string[];
	windows: { start: string; end: string }[];
	sources: Source[];
	budget: {
		requests: number;
		perPartition: number;
		itemsPerPage: number;
		retries: number;
	};
};
export type Candidate = {
	id: string;
	record?: {
		id: string;
		revision: number;
		author: string;
		published: string;
		body: string;
		parent?: string;
		thread?: string;
		metric?: { at: string; value: number };
	};
	review?: { quote: string; supports: boolean };
};
export type Page =
	| { kind: "page"; items: Candidate[]; next: string | null }
	| { kind: "item"; item: Candidate }
	| { kind: "itemUnavailable"; id: string }
	| { kind: "unavailable" | "restricted" }
	| { kind: "backoff"; until: string };
export type Step = {
	operation: string;
	source: string;
	window: number;
	route: string;
	cursor: string | null;
	response: Page;
};

type Sample = {
	candidate: Candidate;
	operation: string;
	captured: string;
	issue: string | null;
};
type Lane = {
	source: string;
	window: number;
	path: number;
	cursor: string | null;
	seen: string[];
	contents: string[];
	attempts: number;
	failures: number;
	retries: Map<string, number>;
	samples: Sample[];
	pageEnd: boolean;
	stop:
		| "end"
		| "restricted"
		| "unavailable"
		| "cycle"
		| "repeated"
		| "budget"
		| null;
};
type Event = { step: Step; at: string };
export type Checkpoint = {
	registry: Registry;
	events: Event[];
	digest: string;
};
function requireThat(ok: unknown, reason: string): asserts ok {
	if (!ok) throw new Error(reason);
}
function label(x: unknown): x is string {
	return typeof x === "string" && !!x.trim() && x === x.trim();
}
function unique(xs: string[]) {
	return (
		Array.isArray(xs) &&
		Array.from(xs).every(label) &&
		new Set(xs).size === xs.length
	);
}
function time(t: string) {
	const n = Date.parse(t);
	requireThat(
		typeof t === "string" &&
			Number.isFinite(n) &&
			(new Date(n).toISOString() === t ||
				new Date(n).toISOString().replace(".000Z", "Z") === t),
		"Invalid UTC date",
	);
	return n;
}
function hash(value: unknown) {
	const json = JSON.stringify(value, (_, v) => {
		if (typeof v === "number")
			requireThat(Number.isFinite(v), "Non-finite input");
		if (v && typeof v === "object" && !Array.isArray(v))
			return Object.fromEntries(
				Object.keys(v)
					.sort()
					.map((key) => [key, v[key]]),
			);
		return v;
	});
	return createHash("sha256").update(json).digest("hex");
}
const normalize = (text: string) =>
	text.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();

function ownership(r: Registry) {
	const owners = new Map<string, number>();
	function claim(source: string, id: string, window: number) {
		const key = JSON.stringify([source, id]);
		requireThat(
			!owners.has(key) || owners.get(key) === window,
			"Conflicting partition ownership",
		);
		owners.set(key, window);
	}
	for (const source of r.sources)
		source.expected.forEach((ids, window) => {
			for (const id of ids ?? []) claim(source.id, id, window);
		});
	return claim;
}

function authorize(r: Registry, a: Access) {
	validateRevisionGrant(a);
	requireThat(
		r.version === "inventory/v1" &&
			label(r.question) &&
			label(r.scope) &&
			r.scope.toLowerCase() !== "unknown" &&
			a.allowed === true &&
			a.scope === r.scope &&
			time(a.now) < time(a.expiresAt),
		"Access denied",
	);
	requireThat(
		r.sources.length &&
			unique(r.sources.map((s) => s.id)) &&
			r.required.length &&
			unique(r.required),
		"Invalid registry",
	);
	const { requests, perPartition, itemsPerPage, retries } = r.budget;
	for (const n of [requests, perPartition, itemsPerPage, retries])
		requireThat(Number.isSafeInteger(n) && n >= 1, "Invalid budget");
	requireThat(r.windows.length, "Missing windows");
	for (const [i, w] of r.windows.entries()) {
		requireThat(
			time(w.start) < time(w.end) &&
				time(w.end) <= time(a.now) &&
				(!i || time(r.windows[i - 1].end) <= time(w.start)),
			"Invalid partition",
		);
	}
	const roots = r.sources.filter((s) => s.mirrorOf === null);
	requireThat(
		unique(roots.map((s) => s.family)) &&
			r.required.every((f) => roots.some((s) => s.family === f)),
		"Invalid families",
	);
	for (const s of r.sources) {
		requireThat(
			label(s.revision) &&
				Object.hasOwn(a.revisions, s.id) &&
				a.revisions[s.id] === s.revision,
			"Revision denied",
		);
		requireThat(
			label(s.author) &&
				r.required.includes(s.family) &&
				(s.access === "read" || s.access === "status"),
			"Invalid source",
		);
		if (s.mirrorOf !== null)
			requireThat(
				roots.some((p) => p.id === s.mirrorOf && p.family === s.family),
				"Invalid mirror",
			);
		requireThat(
			s.paths.length &&
				unique(s.paths.map((p) => p.route)) &&
				s.paths.every((p) => label(p.provider)),
			"Invalid paths",
		);
		requireThat(
			s.expected.length === r.windows.length &&
				Array.from(s.expected).every((x) => x === null || unique(x)),
			"Invalid manifest",
		);
	}
	ownership(r);
}

function validate(
	c: Candidate,
	s: Source,
	w: Registry["windows"][number],
	at: string,
) {
	const x = c.record;
	if (!x) return "candidate";
	if (x.id !== c.id || !Number.isSafeInteger(x.revision) || x.revision < 1)
		return "identity";
	if (x.author !== s.author) return "author";
	if (!label(x.body)) return "body";
	let t: number;
	try {
		t = time(x.published);
		if (t < time(w.start) || t >= time(w.end) || t > time(at)) return "date";
	} catch {
		return "date";
	}
	try {
		if (
			x.metric !== undefined &&
			(!Number.isFinite(x.metric.value) ||
				time(x.metric.at) < t ||
				time(x.metric.at) > time(at))
		)
			return "metric";
	} catch {
		return "metric";
	}
	if (
		(x.parent !== undefined && (!label(x.parent) || x.parent === x.id)) ||
		(x.thread !== undefined && !label(x.thread))
	)
		return "ancestry";
	if (c.review !== undefined) {
		if (!c.review) return "citation";
		const { quote, supports } = c.review;
		if (
			typeof supports !== "boolean" ||
			!label(quote) ||
			!x.body.includes(quote) ||
			x.body.indexOf(quote) !== x.body.lastIndexOf(quote)
		)
			return "citation";
	}
	return null;
}

function empty(source: string, window: number): Lane {
	return {
		source,
		window,
		path: 0,
		cursor: null,
		seen: [],
		contents: [],
		attempts: 0,
		failures: 0,
		retries: new Map(),
		samples: [],
		pageEnd: false,
		stop: null,
	};
}

function latest(l: Lane) {
	const valid = new Map<string, Candidate>();
	const unresolved = new Set<string>();
	const failedRevision = new Map<string, number>();
	for (const { candidate: c, issue } of l.samples) {
		if (issue) {
			unresolved.add(c.id);
			if (
				c.record &&
				c.record.id === c.id &&
				issue !== "author" &&
				Number.isSafeInteger(c.record.revision)
			)
				failedRevision.set(
					c.id,
					Math.max(failedRevision.get(c.id) ?? 0, c.record.revision),
				);
			continue;
		}

		const old = valid.get(c.id);
		requireThat(c.record, "Invalid record");
		if (!old?.record || old.record.revision < c.record.revision)
			valid.set(c.id, c);
		else if (old.record.revision === c.record.revision) {
			const prior = old.record.metric;
			const incoming = c.record.metric;
			const metric =
				prior && (!incoming || time(prior.at) > time(incoming.at))
					? prior
					: incoming;
			valid.set(c.id, {
				...c,
				record: { ...c.record, metric },
				review: old.review ?? c.review,
			});
		}
	}
	// Retain every sample, but only resolved IDs can supply evidence or parents.
	// Compare the highest verified and failed revisions only after seeing all routes.
	for (const id of unresolved) {
		const best = valid.get(id)?.record;
		if (best && best.revision >= (failedRevision.get(id) ?? 0))
			unresolved.delete(id);
		else valid.delete(id);
	}
	return { valid, unresolved };
}

function checkParents(l: Lane) {
	const { valid } = latest(l);
	const done = new Set<string>();
	for (const id of valid.keys()) {
		let current: string | undefined = id;
		const path = new Set<string>();
		while (current !== undefined && !done.has(current)) {
			requireThat(!path.has(current), "Parent cycle");
			path.add(current);
			current = valid.get(current)?.record?.parent;
		}
		for (const seen of path) done.add(seen);
	}
}

function append(
	l: Lane,
	s: Source,
	r: Registry,
	event: Event,
	items: Candidate[],
) {
	for (const item of items) {
		requireThat(label(item.id), "Missing candidate ID");
		const issue = validate(item, s, r.windows[l.window], event.at);
		const x = item.record;
		if (!issue && x) {
			for (const previous of l.samples) {
				const y = previous.candidate.record;
				if (previous.issue || !y || y.id !== x.id) continue;
				requireThat(
					time(y.published) === time(x.published),
					"Publication correction requires rebuild",
				);
				if (y.revision !== x.revision) continue;
				if (item.review && previous.candidate.review)
					requireThat(
						hash(previous.candidate.review) === hash(item.review),
						"Review conflict",
					);
				const { metric: _, published: _published, ...content } = x;
				const { metric: __, published: _priorDate, ...prior } = y;
				requireThat(
					hash(content) === hash(prior),
					"Conflicting record revision",
				);
				if (x.metric && y.metric && time(y.metric.at) === time(x.metric.at))
					requireThat(x.metric.value === y.metric.value, "Metric conflict");
			}
		}
		l.samples.push({
			operation: event.step.operation,
			candidate: item,
			captured: event.at,
			issue,
		});
	}
	checkParents(l);
}

// Reconstruct only from the bounded journal. Checkpoints contain no credentials.
function fold(r: Registry, events: Event[], now: string) {
	const lanes = r.sources.flatMap((s) =>
		r.windows.map((_, i) => empty(s.id, i)),
	);
	const blocked = new Map<string, string>();
	const used = new Set<string>();
	const claim = ownership(r);
	let last = -Infinity;
	for (const event of events) {
		const { step, at } = event;
		const { operation, source, window, route, cursor, response: p } = step;
		requireThat(
			Object.keys(step).every((key) =>
				[
					"operation",
					"source",
					"window",
					"route",
					"cursor",
					"response",
				].includes(key),
			),
			"Unexpected step field",
		);
		requireThat(
			label(operation) && !used.has(operation) && used.size < r.budget.requests,
			"Operation or request budget",
		);
		used.add(operation);
		requireThat(
			time(at) >= last && time(at) <= time(now),
			"Clock moved backwards",
		);
		last = time(at);
		const l = lanes.find((l) => l.source === source && l.window === window);
		const s = r.sources.find((s) => s.id === source);
		requireThat(
			l && s && r.windows.every((w) => time(w.end) <= last),
			"Unknown or open partition",
		);
		const path = s.paths[l.path];
		requireThat(
			path.route === route && cursor === l.cursor,
			"Stale route or cursor",
		);
		requireThat(s.access === "read" || p.kind === "restricted", "Status only");
		const until = blocked.get(path.provider);
		requireThat(!until || time(until) <= last, "Provider backoff");
		requireThat(
			!l.stop ||
				(l.stop === "end" &&
					(p.kind === "item" ||
						p.kind === "itemUnavailable" ||
						((p.kind === "backoff" || p.kind === "restricted") &&
							[...latest(l).unresolved].some(
								(id) => (l.retries.get(id) ?? 0) < r.budget.retries,
							)))),
			"Stopped partition",
		);
		requireThat(l.attempts < r.budget.perPartition, "Partition budget");
		l.attempts++;
		if (p.kind === "item" || p.kind === "itemUnavailable") {
			const id = p.kind === "item" ? p.item.id : p.id;
			const n = l.retries.get(id) ?? 0;
			requireThat(
				latest(l).unresolved.has(id) && n < r.budget.retries,
				"Not retryable",
			);
			l.retries.set(id, n + 1);
			claim(source, id, window);
			if (p.kind === "item") append(l, s, r, event, [p.item]);
			else
				l.samples.push({
					operation,
					candidate: { id },
					captured: at,
					issue: "unavailable",
				});
		} else if (p.kind === "restricted") {
			requireThat(Object.keys(p).length === 1, "Unexpected restricted payload");
			l.stop = "restricted";
		} else if (p.kind === "backoff") {
			requireThat(time(p.until) > last, "Invalid backoff");
			blocked.set(path.provider, p.until);
		} else if (p.kind === "unavailable") {
			if (++l.failures > r.budget.retries) {
				if (l.path + 1 === s.paths.length) l.stop = "unavailable";
				else {
					l.path++;
					l.failures = 0;
					l.cursor = null;
					l.seen = [];
					l.contents = [];
				}
			}
		} else {
			requireThat(
				p.kind === "page" &&
					Array.isArray(p.items) &&
					p.items.length <= r.budget.itemsPerPage &&
					(p.next === null || label(p.next)),
				"Malformed page",
			);
			l.failures = 0;
			for (const item of p.items) claim(source, item.id, window);
			append(l, s, r, event, p.items);
			// Keep all samples above. Only distinct item/content pairs define a page.
			const contents = new Set(
				p.items.map(({ id, record }) =>
					JSON.stringify(
						record && label(record.body) ? [id, normalize(record.body)] : [id],
					),
				),
			);
			const signature = hash([...contents].sort());
			if (p.next !== null && l.seen.includes(p.next)) l.stop = "cycle";
			else if (p.items.length && l.contents.includes(signature))
				l.stop = "repeated";
			else if (p.next === null) {
				l.stop = "end";
				l.pageEnd = true;
			} else {
				l.seen.push(p.next);
				l.contents.push(signature);
				l.cursor = p.next;
			}
		}
		if (!l.stop && l.attempts >= r.budget.perPartition) l.stop = "budget";
	}
	return { lanes, blocked };
}

function seal(registry: Registry, events: Event[]): Checkpoint {
	return structuredClone({
		registry,
		events,
		digest: hash([registry, events]),
	});
}
export function begin(registry: Registry, access: Access) {
	authorize(registry, access);
	return seal(registry, []);
}
function check(state: Checkpoint, access: Access) {
	authorize(state.registry, access);
	requireThat(
		state.digest === hash([state.registry, state.events]),
		"Checkpoint mismatch",
	);
}
export function advance(state: Checkpoint, step: Step, access: Access) {
	check(state, access);
	const prior = state.events.find((e) => e.step.operation === step.operation);
	if (prior) requireThat(hash(prior.step) === hash(step), "Operation conflict");
	const events = prior
		? state.events
		: [...state.events, { step, at: access.now }];
	fold(state.registry, events, access.now);
	return seal(state.registry, events);
}

export function inspect(state: Checkpoint, access: Access) {
	check(state, access);
	const r = state.registry;
	const { lanes, blocked } = fold(r, state.events, access.now);
	const remaining = r.budget.requests - state.events.length;
	const ledger = new RunLedger();
	const rows = lanes.map((l) => {
		const s = r.sources.find((x) => x.id === l.source);
		requireThat(s, "Unknown source");
		const { valid, unresolved } = latest(l);
		const expected = s.expected[l.window];
		const path = s.paths[l.path];
		const entries = [...valid.values()].map((c) => {
			const record = c.record;
			requireThat(record, "Invalid record");
			const parent = record.parent;
			const ancestry = parent
				? valid.has(parent)
					? "direct"
					: "missing"
				: record.thread
					? "thread"
					: "unspecified";
			const start = c.review ? record.body.indexOf(c.review.quote) : null;
			const span =
				c.review && start !== null
					? { start, end: start + c.review.quote.length }
					: null;
			return {
				verification: "verified" as const,
				id: c.id,
				record,
				ancestry,
				review: c.review,
				span,
				bodyDigest: createHash("sha256").update(record.body).digest("hex"),
			};
		});
		const matched =
			expected !== null &&
			expected.length === valid.size &&
			expected.every((id) => valid.has(id));
		const reviewed = entries.every((c) => c.review);
		const until = blocked.get(path.provider);
		const cooling = until !== undefined && time(until) > time(access.now);
		const status =
			l.stop === "restricted"
				? "restricted"
				: l.stop === "end"
					? unresolved.size || !matched
						? "gap"
						: !entries.length
							? "empty"
							: !reviewed
								? "unreviewed"
								: "complete"
					: (l.stop ??
						(!remaining ? "budget" : cooling ? "backoff" : "pending"));
		let observation: Observation = { kind: "missing" };
		if (status === "restricted") observation = { kind: "restricted" };
		else if (status === "complete")
			observation = {
				kind: "observed",
				count: entries.filter((c) => c.review?.supports).length,
				denominator: entries.length,
			};
		else if (
			expected &&
			entries.length &&
			entries.length < expected.length &&
			entries.every((c) => expected.includes(c.id)) &&
			reviewed
		)
			observation = {
				kind: "partial",
				count: entries.filter((c) => c.review?.supports).length,
				denominator: entries.length,
				expected: expected.length,
			};
		const history = state.events.filter(
			(e) => e.step.source === s.id && e.step.window === l.window,
		);
		const w = r.windows[l.window];
		const digest = hash([r, s.id, l.window, history, status]);
		const receipt = ledger.run(
			digest,
			{
				question: r.question,
				protocol: r.version,
				scope: r.scope,
				anchor: w.start,
				capturedAt: history.at(-1)?.at ?? w.end,
				sources: [{ source: s.id, revision: s.revision }],
				parameters: {
					end: w.end,
					registry: hash(r),
					history: hash(history),
					status,
				},
				exclusions: s.mirrorOf === null ? [] : [s.id],
				unit: "document",
				identity: "source and item ID, highest verified revision",
				observation,
			},
			access,
		);
		const retries = [...unresolved].filter(
			(id) => (l.retries.get(id) ?? 0) < r.budget.retries,
		);
		return {
			source: s.id,
			family: s.family,
			mirrorOf: s.mirrorOf,
			window: l.window,
			status,
			pageEnd: l.pageEnd,
			route: path.route,
			provider: path.provider,
			cursor: l.cursor,
			attempts: l.attempts,
			retryable:
				!cooling &&
				remaining &&
				l.attempts < r.budget.perPartition &&
				(!l.stop || l.stop === "end")
					? retries
					: [],
			samples: l.samples,
			entries,
			receipt,
		};
	});
	const windows = r.windows.map((w, i) => {
		const roots = rows.filter(
			(x) => x.window === i && x.mirrorOf === null && x.status === "complete",
		);
		const texts = new Map<string, string>();
		const answers = new Set<boolean>();
		let duplicate = false;
		for (const root of roots)
			for (const item of root.entries) {
				const key = normalize(item.record.body);
				if (texts.has(key) && texts.get(key) !== root.source) duplicate = true;
				texts.set(key, root.source);
				requireThat(item.review, "Unreviewed");
				answers.add(item.review.supports);
			}
		const decision =
			roots.length !== r.required.length
				? "withhold"
				: duplicate || answers.size !== 1
					? "review"
					: answers.has(true)
						? "positive"
						: "negative";
		return { ...w, families: roots.map((x) => x.family), decision };
	});
	return structuredClone({
		rows,
		windows,
		remaining,
		backoff: Object.fromEntries(
			[...blocked].filter(([, t]) => time(t) > time(access.now)),
		),
	});
}
