import { createHash } from "node:crypto";
import { checkSplit, type evaluate } from "../evaluation/lineage/evaluate";
import { type Discovery, discover, type Plan } from "./discovery";
import { type Access, RunLedger, type RunReceipt } from "./observations";
import { type Receipt, replay } from "./replay";

type Rows = ReturnType<typeof evaluate>["rows"];
export type Evidence = { receipt: RunReceipt; rows?: Rows };
export type Definition = { id: string; parents: string[] } & (
	| { operator: "input/v1" | "contrast/v1" | "bundle/v1" }
	| { operator: "discovery/v1"; plan: Plan }
);
type Grants = Record<string, Access>;
type Reference = { id: string; version: string };
type Gap = { id: string; kind: string; day?: string };
type Bundle = {
	excluded: { id: string; source: string }[];
	dissent: { id: string; source: string }[];
};
type Decision = "accepted" | "disputed";
export type Finding = Reference & {
	parents: Reference[];
	gaps: Gap[];
	review: Decision | null;
} & (
		| { operator: "input/v1"; value: Evidence }
		| { operator: "contrast/v1"; value: Receipt }
		| { operator: "discovery/v1"; value: Discovery }
		| { operator: "bundle/v1"; value: Bundle }
	);

function digest(data: unknown) {
	return createHash("sha256").update(JSON.stringify(data)).digest("hex");
}
function ordered(definitions: Definition[]) {
	const nodes = new Map<string, Definition>();
	for (const node of structuredClone(definitions)) {
		if (typeof node.id !== "string" || !node.id.trim() || nodes.has(node.id))
			throw new Error("Invalid or duplicate finding ID");
		if (
			!Array.isArray(node.parents) ||
			new Set(node.parents).size !== node.parents.length
		)
			throw new Error("Invalid parent list");
		switch (node.operator) {
			case "input/v1":
				if (node.parents.length) throw new Error("Input cannot have parents");
				break;
			case "contrast/v1":
				if (node.parents.length !== 4)
					throw new Error("Contrast needs four ordered parents");
				break;
			case "discovery/v1": {
				const { start, end, thresholdPP } = node.plan;
				node.plan = { start, end, thresholdPP };
				if (!node.parents.length) throw new Error("Missing observations");
				break;
			}
			case "bundle/v1":
				if (!node.parents.length) throw new Error("Missing parents");
				break;
			default:
				throw new Error("Unknown operator version");
		}
		nodes.set(node.id, node);
	}
	const sorted: Definition[] = [];
	const active = new Set<string>(),
		done = new Set<string>();
	function visit(id: string) {
		if (done.has(id)) return;
		if (active.has(id)) throw new Error("Finding cycle");
		const node = nodes.get(id);
		if (!node) throw new Error("Unknown parent");
		active.add(id);
		for (const parent of node.parents) {
			visit(parent);
			if (
				node.operator !== "bundle/v1" &&
				nodes.get(parent)?.operator !== "input/v1"
			)
				throw new Error("Expected observation parent");
		}
		active.delete(id);
		done.add(id);
		sorted.push(node);
	}
	for (const id of nodes.keys()) visit(id);
	return sorted;
}

function grant(grants: Grants, id: string) {
	if (!Object.hasOwn(grants, id)) throw new Error("Missing grant");
	return grants[id];
}

function verify(input: Evidence, access: Access): Evidence {
	const { receipt, rows } = input;
	const ledger = new RunLedger();
	const checked = ledger.run(receipt.operation, receipt.study, access);
	// Check the recorded time interval separately from current permission.
	ledger.run(receipt.operation, checked.study, {
		...access,
		now: receipt.checkedAt,
		expiresAt: receipt.expiresAt,
	});
	if (checked.digest !== receipt.digest)
		throw new Error("Invalid evidence digest");
	const study = checked.study;
	if (study.protocol === "interpretation/v1") {
		if (!Array.isArray(rows) || digest(rows) !== study.parameters.rowsDigest)
			throw new Error("Missing or altered judgments");
		const split = checkSplit(rows);
		const sources = new Map(study.sources.map((s) => [s.source, s.revision]));
		const excluded = new Set(study.exclusions);
		const o = study.observation;
		if (
			rows.length !== sources.size ||
			rows.some(
				({ account: a }) =>
					sources.get(a.source) !== a.revision ||
					excluded.has(a.source) !== (a.relation === "copy"),
			) ||
			excluded.size !== rows.length - split.denominator ||
			o.kind !== "observed" ||
			o.denominator !== split.denominator ||
			o.count !== split.disagreements.either
		)
			throw new Error("Inconsistent interpretation receipt");
	} else if (rows !== undefined) throw new Error("Unexpected judgments");
	return {
		receipt: {
			...checked,
			checkedAt: receipt.checkedAt,
			expiresAt: receipt.expiresAt,
		},
		...(rows ? { rows: structuredClone(rows) } : {}),
	};
}

function observations(parents: Finding[]) {
	const receipts = parents.map((p) => {
		if (p.operator !== "input/v1") throw new Error("Expected observation");
		return p.value.receipt;
	});
	const first = receipts[0].study;
	if (
		first.unit === "unknown" ||
		!first.identity ||
		receipts.some(
			({ study }) =>
				study.unit !== first.unit ||
				study.identity !== first.identity ||
				study.protocol !== first.protocol ||
				study.question !== first.question ||
				study.scope !== first.scope,
		)
	)
		throw new Error("Incompatible units or study design");
	return receipts;
}

function contrast(receipts: RunReceipt[]) {
	const [before, after, controlBefore, controlAfter] = receipts.map(
		({ study }) => {
			const o = study.observation;
			return o.kind === "observed"
				? { hits: o.count, total: o.denominator }
				: undefined;
		},
	);
	return replay({
		news: { before, after },
		bulletins: { before: controlBefore, after: controlAfter },
	});
}

function bundle(leaves: Map<string, Evidence>): Bundle {
	const result: Bundle = { excluded: [], dissent: [] };
	for (const [id, { receipt, rows }] of leaves) {
		for (const source of receipt.study.exclusions)
			result.excluded.push({ id, source });
		for (const row of rows ?? [])
			if (row.dissent) result.dissent.push({ id, source: row.account.source });
	}
	return result;
}

type Stored = { finding: Finding; leaves: Map<string, Evidence> };

function checkSeries(entry: Stored, grants: Grants) {
	if (entry.finding.operator !== "discovery/v1") return;
	const access = grant(grants, entry.finding.parents[0].id);
	for (const input of entry.leaves.values()) verify(input, access);
}

export class FindingGraph {
	readonly #order: Definition[];
	readonly #history = new Map<string, Stored>();
	readonly #operations = new Map<string, string>();
	#current = new Map<string, Stored>();

	constructor(definitions: Definition[]) {
		this.#order = ordered(definitions);
	}

	read(version: string, grants: Grants): Finding {
		const entry = this.#history.get(version);
		if (!entry) throw new Error("Unknown version");
		for (const [id, input] of entry.leaves) verify(input, grant(grants, id));
		const pending = new Set([entry]);
		for (const item of pending) {
			checkSeries(item, grants);
			for (const parent of item.finding.parents) {
				const ancestor = this.#history.get(parent.version);
				if (!ancestor) throw new Error("Missing parent version");
				pending.add(ancestor);
			}
		}
		return structuredClone(entry.finding);
	}

	review(id: string, version: string, decision: Decision, grants: Grants) {
		const item = this.#current.get(id);
		if (!item || item.finding.version !== version)
			throw new Error("Stale review");
		if (decision !== "accepted" && decision !== "disputed")
			throw new Error("Invalid decision");
		this.read(version, grants);
		item.finding.review = decision;
	}

	run(inputs: Record<string, Evidence>, grants: Grants) {
		const next = new Map<string, Stored>();
		const operations = new Map<string, string>();
		const recomputed: string[] = [],
			invalidated: string[] = [];
		for (const node of this.#order) {
			const { id, operator } = node;
			const parents = node.parents.map((key) => next.get(key) as Stored);
			const refs = parents.map(({ finding: { id, version } }) => ({
				id,
				version,
			}));
			const previous = this.#current.get(id);
			let evidence: Evidence | undefined;
			if (operator === "input/v1") {
				if (!Object.hasOwn(inputs, id)) throw new Error("Missing input");
				evidence = verify(inputs[id], grant(grants, id));
				const { operation, digest: hash } = evidence.receipt;
				const prior = this.#operations.get(operation);
				if (
					operations.has(operation) ||
					(prior !== undefined && prior !== hash)
				)
					throw new Error("Duplicate or conflicting operation");
				operations.set(operation, hash);
			}
			const plan = operator === "discovery/v1" ? node.plan : undefined;
			const version = digest({
				id,
				operator,
				parents: refs,
				plan,
				operation: evidence?.receipt.operation,
				digest: evidence?.receipt.digest,
			});
			if (previous?.finding.version === version) {
				checkSeries(previous, grants);
				next.set(id, previous);
				continue;
			}
			if (this.#history.has(version))
				throw new Error("Superseded version: use a fresh correction operation");
			const leaves = new Map<string, Evidence>();
			for (const parent of parents)
				for (const [key, input] of parent.leaves) leaves.set(key, input);
			let finding: Finding;
			const gaps: Gap[] = [
				...new Map(
					parents.flatMap((p) =>
						p.finding.gaps.map((g) => [JSON.stringify(g), g] as const),
					),
				).values(),
			];
			const base = { id, version, parents: refs, review: null, gaps };
			if (operator === "input/v1") {
				if (!evidence) throw new Error("Missing input");
				leaves.set(id, evidence);
				finding = { ...base, operator, value: evidence };
				const kind = evidence.receipt.study.observation.kind;
				if (kind !== "observed") gaps.push({ id, kind });
			} else if (operator === "bundle/v1")
				finding = { ...base, operator, value: bundle(leaves) };
			else {
				const receipts = observations(parents.map((p) => p.finding));
				if (operator === "discovery/v1") {
					const result = discover(
						receipts,
						node.plan,
						grant(grants, node.parents[0]),
					);
					for (const gap of result.gaps)
						if (gap.kind === "absent")
							gaps.push({ id, kind: gap.kind, day: gap.day });
					finding = { ...base, operator, value: result };
				} else finding = { ...base, operator, value: contrast(receipts) };
			}

			next.set(id, { finding, leaves });
			recomputed.push(id);
			if (previous?.finding.review) invalidated.push(id);
		}
		if (operations.size !== Object.keys(inputs).length)
			throw new Error("Unexpected input");
		// Commit only after every node and grant has passed.
		for (const [op, hash] of operations) this.#operations.set(op, hash);
		for (const entry of next.values())
			this.#history.set(entry.finding.version, entry);
		this.#current = next;
		return {
			recomputed,
			invalidated,
			findings: structuredClone(
				Object.fromEntries([...next].map(([id, item]) => [id, item.finding])),
			),
		};
	}
}
