import {
	advance,
	begin,
	type Candidate,
	inspect,
	type Registry,
	type Step,
} from "../src/inventory";

export function scenario(topic: "museum" | "river") {
	const museum = topic === "museum";
	const start = (day: number) => `2031-04-${day}T00:00:00Z`;
	const windows = [12, 13].map((day) => ({
		start: start(day),
		end: start(day + 1),
	}));
	const registry: Registry = {
		version: "inventory/v1",
		scope: topic,
		question: museum
			? "Which notices report Flint Gallery opening before 09:00 UTC?"
			: "Which reports put Silt Bend above 100 cm at datum D at noon UTC?",
		required: ["desk", "field"],
		windows,
		budget: { requests: 24, perPartition: 8, itemsPerPage: 5, retries: 1 },
		sources: ["original", "observer", "digest"].map((id, i) => ({
			id,
			revision: "v1",
			author: topic + "-" + id,
			family: i === 1 ? "field" : "desk",
			mirrorOf: i === 2 ? "original" : null,
			access: "read",
			paths: [
				{ provider: i === 2 ? "press" : "index", route: "recent" },
				{ provider: "shelf", route: "archive" },
			],
			expected: [["notice"], ["update"]],
		})),
	};
	const grant = {
		allowed: true,
		scope: topic,
		revisions: Object.fromEntries(
			registry.sources.map((s) => [s.id, s.revision]),
		),
		now: start(15),
		expiresAt: start(18),
	};
	const steps: Step[] = registry.sources.map(({ id, author }, i) => {
		const quote = museum ? "09:30 UTC" : i === 1 ? "111 cm" : "112 cm";
		const body =
			(i === 1 ? "I recorded " : "Log reports ") +
			(museum
				? "Flint Gallery opening at "
				: "Silt Bend at noon UTC relative to datum D, ") +
			quote +
			".";
		const item: Candidate = {
			id: "notice",
			record: {
				id: "notice",
				author,
				body,
				published: "2031-04-12T14:00:00Z",
				revision: 1,
				metric: { at: start(14), value: 3 },
			},
			review: { quote, supports: !museum },
		};
		return {
			source: id,
			operation: id + "-first",
			window: 0,
			route: "recent",
			cursor: null,
			response: { kind: "page", items: [item], next: null },
		};
	});
	steps.push(
		{
			source: "original",
			operation: "gap",
			window: 1,
			route: "recent",
			cursor: null,
			response: { kind: "page", items: [], next: null },
		},
		{
			source: "observer",
			operation: "closed",
			window: 1,
			route: "recent",
			cursor: null,
			response: { kind: "restricted" },
		},
	);
	return { registry, grant, steps };
}

if (import.meta.main) {
	for (const topic of ["museum", "river"] as const) {
		const { registry, grant, steps } = scenario(topic);
		let checkpoint = begin(registry, grant);
		for (const step of steps) {
			checkpoint = advance(JSON.parse(JSON.stringify(checkpoint)), step, grant);
		}
		const { windows, rows } = inspect(checkpoint, grant);
		console.log(
			JSON.stringify({
				topic,
				checkpoint: checkpoint.digest,
				windows,
				inventory: rows.map(({ source, window, status, receipt }) => ({
					source,
					window,
					status,
					observation: receipt.study.observation,
				})),
			}),
		);
	}
}
