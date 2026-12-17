import { createHash } from "node:crypto";

export type Observation =
	| { kind: "missing" | "restricted" }
	| { kind: "observed" | "simulated"; count: number; denominator: number }
	| { kind: "partial"; count: number; denominator: number; expected: number };

export type Study = {
	question: string;
	protocol: string;
	scope: string;
	sources: { source: string; revision: string }[];
	anchor: string;
	capturedAt: string;
	parameters: Record<string, string | number | boolean>;
	exclusions: string[];
	unit: "document" | "mention" | "unknown";
	identity: string | null;
	observation: Observation;
};

// Supplied by the trusted caller on every invocation, including retries.
export type Access = {
	allowed: boolean;
	scope: string | null;
	revisions: Record<string, string>;
	now: string;
	expiresAt: string;
};

export type RunReceipt = {
	operation: string;
	digest: string;
	checkedAt: string;
	expiresAt: string;
	study: Study;
};

function requireValid(condition: unknown, field: string): asserts condition {
	if (!condition) throw new Error(`Invalid or unauthorized ${field}`);
}
function label(value: string) {
	requireValid(
		typeof value === "string" && value.trim() !== "" && value === value.trim(),
		"label",
	);
	return value;
}
function time(value: string) {
	const date = new Date(value);
	requireValid(
		typeof value === "string" &&
			Number.isFinite(date.valueOf()) &&
			(date.toISOString() === value ||
				date.toISOString().replace(".000Z", "Z") === value),
		"UTC timestamp",
	);
	return date.valueOf();
}

function measurement(value: Observation): Observation {
	const { kind } = value;
	if (kind === "missing" || kind === "restricted") {
		requireValid(Object.keys(value).length === 1, "absent count");
		return { kind };
	}
	requireValid(
		kind === "observed" || kind === "simulated" || kind === "partial",
		"coverage",
	);
	const { count, denominator } = value;
	requireValid(
		Number.isSafeInteger(denominator) &&
			denominator > 0 &&
			Number.isSafeInteger(count) &&
			count >= 0 &&
			count <= denominator,
		"counts",
	);
	if (kind === "partial") {
		const { expected } = value;
		requireValid(
			Object.keys(value).length === 4 &&
				Number.isSafeInteger(expected) &&
				expected > denominator,
			"partial coverage",
		);
		return { kind, count, denominator, expected };
	}
	requireValid(Object.keys(value).length === 3, "coverage fields");
	return { kind, count, denominator };
}

export function uniqueDocuments(study: Study) {
	if (study.unit !== "document" || !study.identity?.trim()) return undefined;
	const value = measurement(study.observation);
	return value.kind === "observed" ? value.count : undefined;
}

export function validateRevisionGrant(access: Access) {
	requireValid(
		access.revisions &&
			Object.getPrototypeOf(access.revisions) === Object.prototype,
		"revision grant",
	);
}

function canonical(input: Study, access: Access): Study {
	const scope = label(input.scope);
	requireValid(
		access.allowed === true &&
			scope.toLowerCase() !== "unknown" &&
			access.scope === scope &&
			time(access.now) < time(access.expiresAt),
		"scope",
	);
	requireValid(
		time(input.anchor) <= time(input.capturedAt) &&
			time(input.capturedAt) <= time(access.now),
		"time order",
	);
	requireValid(Array.isArray(input.sources) && input.sources.length, "sources");
	validateRevisionGrant(access);
	const seen = new Set<string>();
	const sources = Array.from(input.sources, ({ source, revision }) => {
		requireValid(!seen.has(label(source)), "source conflict");
		seen.add(source);
		requireValid(
			Object.hasOwn(access.revisions, source) &&
				access.revisions[source] === label(revision),
			"source revision",
		);
		return { source, revision };
	}).sort((a, b) => (a.source < b.source ? -1 : 1));
	const { unit, parameters } = input;
	requireValid(
		unit === "document" || unit === "mention" || unit === "unknown",
		"unit",
	);
	requireValid(
		parameters && Object.getPrototypeOf(parameters) === Object.prototype,
		"parameters",
	);
	const entries = Object.keys(parameters)
		.sort()
		.map((key) => {
			const value = parameters[label(key)];
			requireValid(
				typeof value === "string" ||
					typeof value === "boolean" ||
					Number.isFinite(value),
				"parameter",
			);
			return [key, value] as const;
		});
	requireValid(Array.isArray(input.exclusions), "exclusions");
	return {
		question: label(input.question),
		protocol: label(input.protocol),
		scope,
		sources,
		anchor: input.anchor,
		capturedAt: input.capturedAt,
		parameters: Object.fromEntries(entries),
		exclusions: [...new Set(Array.from(input.exclusions, label))].sort(),
		unit,
		identity: input.identity === null ? null : label(input.identity),
		observation: measurement(input.observation),
	};
}

export class RunLedger {
	readonly #records = new Map<string, RunReceipt>();
	get size() {
		return this.#records.size;
	}
	run(operation: string, input: Study, access: Access): RunReceipt {
		label(operation);
		const study = canonical(input, access);
		const digest = createHash("sha256")
			.update(JSON.stringify(study))
			.digest("hex");
		const existing = this.#records.get(operation);
		if (existing) {
			if (existing.digest !== digest)
				throw new Error("Operation digest conflict");
			return structuredClone(existing);
		}
		const receipt = {
			operation,
			digest,
			checkedAt: access.now,
			expiresAt: access.expiresAt,
			study,
		};
		this.#records.set(operation, receipt);
		return structuredClone(receipt);
	}
}
