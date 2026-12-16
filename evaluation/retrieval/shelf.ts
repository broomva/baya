import { type Evidence, FindingGraph } from "../../src/findings";
import { type Access, RunLedger } from "../../src/observations";
import { documents } from "./cases.json";
import { type Mode, score } from "./rank";

const ids = Object.keys(documents);
export const grant: Access = {
	allowed: true,
	scope: "notices",
	revisions: Object.fromEntries(ids.map((id) => [id, "v1"])),
	now: "2025-02-01T00:00:00Z",
	expiresAt: "2025-03-01T00:00:00Z",
};
type Hit = { id: string; version: string; score: number };
type Decision = {
	id: string;
	version: string;
	quote: string;
	accepted: boolean;
};

// One immutable collection per instance. The trusted caller supplies fresh access.
export class Shelf {
	#comparisons = 0;
	get comparisons() {
		return this.#comparisons;
	}
	readonly #graph = new FindingGraph([
		...ids.map((id) => ({ id, operator: "input/v1" as const, parents: [] })),
		{ id: "shelf", operator: "bundle/v1", parents: ids },
	]);
	readonly #versions = new Map<string, string>();
	readonly #cache = new Map<string, Hit[]>();
	readonly #access: () => Access;
	constructor(access: () => Access) {
		this.#access = access;
		const ledger = new RunLedger();
		const inputs: Record<string, Evidence> = {};
		const grants = this.#grants();
		for (const [source, text] of Object.entries(documents)) {
			inputs[source] = {
				receipt: ledger.run(
					source,
					{
						question: "Which notices were indexed?",
						protocol: "notices/v1",
						scope: "notices",
						sources: [{ source, revision: "v1" }],
						anchor: "2025-01-01T00:00:00Z",
						capturedAt: "2025-01-31T00:00:00Z",
						unit: "document",
						identity: "one per notice",
						parameters: { text },
						exclusions: [],
						observation: { kind: "observed", count: 1, denominator: 1 },
					},
					grants[source],
				),
			};
		}
		const { findings } = this.#graph.run(inputs, grants);
		for (const row of Object.values(findings))
			this.#versions.set(row.id, row.version);
	}
	#grants() {
		const current = this.#access();
		return Object.fromEntries(ids.map((id) => [id, current]));
	}
	#get(id: string) {
		const version = this.#versions.get(id);
		if (!version) throw new Error("Unknown notice");
		return this.#graph.read(version, this.#grants());
	}
	trace() {
		return this.#get("shelf").parents;
	}
	read(id: string) {
		const row = this.#get(id);
		if (
			row.operator !== "input/v1" ||
			typeof row.value.receipt.study.parameters.text !== "string"
		)
			throw new Error("Expected notice");
		return row.value.receipt.study.parameters.text;
	}
	search(query: string, mode: Mode) {
		const refs = this.trace();
		const key = JSON.stringify([mode, query]);
		const cached = this.#cache.get(key);
		if (cached) return structuredClone(cached);
		const hits = refs
			.map((ref) => {
				const value = score(query, this.read(ref.id), mode);
				this.#comparisons++;
				return { ...ref, score: value };
			})
			.filter((h) => h.score > 0)
			.sort(
				(a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
			)
			.slice(0, 2);
		this.#cache.set(key, hits);
		return structuredClone(hits);
	}
	cite({ id, version, quote, accepted }: Decision) {
		const text = this.read(id);
		const start = text.indexOf(quote);
		if (
			accepted !== true ||
			version !== this.#versions.get(id) ||
			!quote.trim() ||
			start < 0 ||
			start !== text.lastIndexOf(quote)
		)
			throw new Error("Need accepted, unique verbatim span at this version");
		return { id, version, quote, start, end: start + quote.length };
	}
}
