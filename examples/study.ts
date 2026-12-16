import type { Access, Study } from "../src/observations";

export const study: Study = {
	question: "How many notices mention weekend hours?",
	protocol: "notice-coding/v1",
	scope: "public-notices",
	sources: [{ source: "archive", revision: "v1" }],
	anchor: "2025-01-01T00:00:00Z",
	capturedAt: "2025-01-31T00:00:00Z",
	parameters: { language: "en", limit: 50 },
	exclusions: ["draft", "withdrawn"],
	unit: "document",
	identity: "one per notice ID",
	observation: { kind: "observed", count: 0, denominator: 50 },
};
export const access: Access = {
	allowed: true,
	scope: "public-notices",
	revisions: { archive: "v1" },
	now: "2025-02-01T00:00:00Z",
	expiresAt: "2025-02-10T00:00:00Z",
};
