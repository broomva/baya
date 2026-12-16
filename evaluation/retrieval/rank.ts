export type Mode = "exact" | "lexical" | "hybrid";
export const modes: Mode[] = ["exact", "lexical", "hybrid"];
const synonyms: Record<string, string> = {
	telescopes: "telescope",
	lends: "loans",
	entry: "admission",
	bikes: "bicycles",
	boats: "ferry",
	depart: "leaves",
	dawn: "sunrise",
};
const tokens = (s: string) => s.toLowerCase().match(/[a-z]+/g) ?? [];
export function score(query: string, text: string, mode: Mode) {
	const terms = tokens(query),
		words = tokens(text);
	if (!terms.length) return 0;
	const phrase = (" " + words.join(" ") + " ").includes(
		" " + terms.join(" ") + " ",
	);
	if (mode === "exact") return Number(phrase);
	const normalize = (s: string) =>
		mode === "hybrid" && Object.hasOwn(synonyms, s) ? synonyms[s] : s;
	const bag = new Set(words.map(normalize));
	const hits = terms.filter((t) => bag.has(normalize(t))).length;
	const coverage = hits / terms.length;
	if (coverage < 0.5) return 0;
	return coverage + (mode === "hybrid" && phrase ? 1 : 0);
}
