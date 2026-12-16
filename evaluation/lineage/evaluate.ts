type Account = {
	source: string;
	revision: string;
	family: string;
	relation: string;
	parent: string | null;
	text: string;
};
type Judgment = {
	source: string;
	revision: string;
	quote: string;
	stance: string;
	origin: string | null;
	reason: string;
};
type CreationRecord = {
	source: string;
	revision: string;
	author: string;
	quote: string;
};
function check(ok: unknown, issue: string): asserts ok {
	if (!ok) throw new Error(issue);
}
function present(value: unknown) {
	return (
		typeof value === "string" && value.length > 0 && value === value.trim()
	);
}
function normalize(text: string) {
	return text.normalize("NFC").toLowerCase().replace(/\s+/gu, " ").trim();
}

function validate(calibration: Account[], holdout: Account[]) {
	const held = new Set(holdout.map((row) => row.family));
	check(
		held.size === 1 &&
			calibration.length > 0 &&
			!calibration.some((row) => held.has(row.family)),
		"Reserve one unseen family",
	);
	return validateAccounts([...calibration, ...holdout]);
}

function validateAccounts(accounts: Account[]) {
	const seen = new Map<string, Account>();
	const families = new Set<string>();
	const texts = new Set<string>();
	for (const row of accounts) {
		check(
			[row.family, row.source, row.revision, row.text].every(present) &&
				!seen.has(row.source),
			"Invalid or duplicate source",
		);
		const text = normalize(row.text);
		if (row.relation === "root") {
			check(
				row.parent === null && !families.has(row.family),
				"Expected one root per family",
			);
			families.add(row.family);
		} else {
			const parent = row.parent === null ? undefined : seen.get(row.parent);
			check(
				parent && parent.family === row.family,
				"Parent must precede child in same family",
			);
			check(
				row.relation === "variant" || row.relation === "copy",
				"Unknown relation",
			);
			if (row.relation === "copy")
				check(normalize(parent.text) === text, "Copy differs from parent");
		}
		check(
			row.relation === "copy" || !texts.has(text),
			"Repeated text must be linked as a copy",
		);
		texts.add(text);
		seen.set(row.source, row);
	}
	return accounts;
}

function sheet(answers: Judgment[], size: number) {
	const index = new Map(answers.map((a) => [a.source, a]));
	check(
		answers.length === size && index.size === size,
		"Expected one answer per source",
	);
	return (row: Account) => {
		const answer = index.get(row.source);
		check(
			answer && row.revision === answer.revision,
			"Unknown source or stale revision",
		);
		check(
			["endorse", "oppose", "report", "unclear"].includes(answer.stance) &&
				present(answer.reason) &&
				(answer.origin === null || present(answer.origin)),
			"Invalid judgment",
		);
		check(present(answer.quote), "Empty citation");
		const start = row.text.indexOf(answer.quote);
		check(
			start >= 0 && start === row.text.lastIndexOf(answer.quote),
			"Expected a unique verbatim citation",
		);
		return { ...answer, start, end: start + answer.quote.length };
	};
}

function pair(
	account: Account,
	model: ReturnType<typeof sheet>,
	reviewer: ReturnType<typeof sheet>,
) {
	const a = model(account),
		b = reviewer(account);
	return {
		account,
		model: a,
		reviewer: b,
		dissent: a.stance !== b.stance || a.origin !== b.origin,
	};
}

function summarize(rows: ReturnType<typeof pair>[]) {
	const eligible = rows.filter((row) => row.account.relation !== "copy");
	const families = [
		...new Set(eligible.map((row) => row.account.family)),
	].sort();
	const endorsements = new Set<string>(),
		opposition = new Set<string>();
	const disagreements = { stance: 0, origin: 0, either: 0 };
	for (const { account, model, reviewer, dissent } of eligible) {
		if (model.stance !== reviewer.stance) disagreements.stance++;
		if (model.origin !== reviewer.origin) disagreements.origin++;
		if (dissent) disagreements.either++;
		if (reviewer.stance === "endorse") endorsements.add(account.family);
		if (reviewer.stance === "oppose") opposition.add(account.family);
	}
	return {
		families,
		denominator: eligible.length,
		disagreements,
		rate: disagreements.either / eligible.length,
		support: families.filter((f) => endorsements.has(f) && !opposition.has(f)),
		contested: families.filter((f) => endorsements.has(f) && opposition.has(f)),
	};
}

// Replay one previously evaluated split without inferring a new holdout.
export function checkSplit(rows: ReturnType<typeof pair>[]) {
	const accounts = validateAccounts(rows.map((row) => row.account));
	const model = sheet(
		rows.map((row) => row.model),
		rows.length,
	);
	const reviewer = sheet(
		rows.map((row) => row.reviewer),
		rows.length,
	);
	for (const [index, account] of accounts.entries()) {
		const expected = pair(account, model, reviewer);
		const row = rows[index];
		check(expected.dissent === row.dissent, "Inconsistent dissent");
		for (const role of ["model", "reviewer"] as const) {
			check(
				row[role].source === account.source &&
					row[role].start === expected[role].start &&
					row[role].end === expected[role].end,
				"Invalid judgment reference",
			);
		}
	}
	return summarize(rows);
}

// Creation records must be independently authenticated by the caller.
// Neither a lineage root nor two matching guesses establish origin.
export function evaluate(
	calibration: Account[],
	holdout: Account[],
	model: Judgment[],
	reviewer: Judgment[],
	records: CreationRecord[] = [],
) {
	const accounts = validate(calibration, holdout);
	const a = sheet(model, accounts.length),
		b = sheet(reviewer, accounts.length);
	const rows = accounts.map((account) => pair(account, a, b));
	const authors = new Set<string>();
	for (const record of records) {
		const row = rows.find((r) => r.account.source === record.source);
		check(
			row &&
				row.account.relation === "root" &&
				row.account.revision === record.revision &&
				present(record.author) &&
				present(record.quote) &&
				row.account.text.includes(record.quote),
			"Invalid creation record",
		);
		authors.add(record.author);
	}
	return structuredClone({
		rubric: "interpretation/v1",
		rows,
		origin: authors.size === 1 ? records[0].author : null,
		records,
		calibration: summarize(rows.slice(0, calibration.length)),
		holdout: summarize(rows.slice(calibration.length)),
	});
}
