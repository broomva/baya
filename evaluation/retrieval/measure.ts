import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { queries } from "./cases.json";
import judgments from "./judgments.json";
import { type Mode, modes } from "./rank";
import { grant, Shelf } from "./shelf";

function checkPins() {
	for (const [file, pin] of Object.entries({
		"cases.json":
			"5f38fd0f0a0507158dcba410cf1d08d60fe388a4b87dfdd335395662fe18301a",
		"rank.ts":
			"353942ad07f0c0d66ae851be527add86944686ff8cd13252b621446fd074fb73",
		"judgments.json":
			"d6e8d1e1e3226f2f54100bce12d489fec6f68f88f3cba4ed5d468ffb320542ab",
	})) {
		const bytes = readFileSync(new URL(file, import.meta.url));
		if (createHash("sha256").update(bytes).digest("hex") !== pin)
			throw new Error("Changed evaluation material: " + file);
	}
}

export function measure(mode: Mode) {
	checkPins();
	const shelf = new Shelf(() => grant);
	const falsePositives: string[] = [],
		misses: string[] = [];
	let tp = 0;
	const start = performance.now();
	const results = Object.entries(queries).map(([id, query]) => {
		const hits = shelf.search(query, mode);

		return { id, hits };
	});
	const elapsedMs = performance.now() - start;
	for (const { id, hits } of results) {
		const relevant: string[] = judgments[id as keyof typeof judgments];
		for (const hit of hits)
			if (relevant.includes(hit.id)) tp++;
			else falsePositives.push(id + "/" + hit.id);
		for (const source of relevant)
			if (!hits.some((h) => h.id === source)) misses.push(id + "/" + source);
	}
	const fp = falsePositives.length,
		fn = misses.length;
	return {
		mode,
		tp,
		fp,
		fn,
		precision: tp / (tp + fp),
		recall: tp / (tp + fn),
		falsePositives,
		misses,
		scored: shelf.comparisons,
		elapsedMs,
	};
}

if (import.meta.main) {
	for (const mode of modes) {
		const report = measure(mode);
		const times = Array.from(
			{ length: 21 },
			() => measure(mode).elapsedMs,
		).sort((a, b) => a - b);
		console.log(JSON.stringify({ ...report, medianMs: times[10] }));
	}
}
