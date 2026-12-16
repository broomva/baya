export type Receipt =
	| { status: "withheld"; missing: string[] }
	| {
			status: "compared";
			changesPP: { news: number; bulletins: number };
			differencePP: number;
	  };

function object(value: unknown, path: string): Record<string, unknown> {
	if (typeof value !== "object" || value === null || Array.isArray(value))
		throw new Error(`${path}: expected an object`);
	return value as Record<string, unknown>;
}

function rate(value: unknown, path: string, missing: string[]) {
	if (value === undefined) {
		missing.push(path);
		return;
	}
	const { hits, total } = object(value, path);
	if (
		typeof hits !== "number" ||
		typeof total !== "number" ||
		!Number.isSafeInteger(hits) ||
		!Number.isSafeInteger(total) ||
		total <= 0 ||
		hits < 0 ||
		hits > total
	)
		throw new Error(
			`${path}: expected integer counts with 0 <= hits <= total and total > 0`,
		);
	return { numerator: BigInt(hits), denominator: BigInt(total) };
}

type Fraction = { numerator: bigint; denominator: bigint };

function subtract(a: Fraction, b: Fraction): Fraction {
	return {
		numerator: a.numerator * b.denominator - b.numerator * a.denominator,
		denominator: a.denominator * b.denominator,
	};
}

// Scale to millionths of a percentage point before rounding the exact ratio.
function points({ numerator, denominator }: Fraction) {
	const magnitude = numerator < 0n ? -numerator : numerator;
	const rounded = (magnitude * 100_000_000n + denominator / 2n) / denominator;
	return Number(numerator < 0n ? -rounded : rounded) / 1_000_000;
}

export function replay(input: unknown): Receipt {
	const data = object(input, "input");
	const missing: string[] = [];
	function change(name: string) {
		const group = data[name] === undefined ? {} : object(data[name], name);
		const before = rate(group.before, `${name}.before`, missing);
		const after = rate(group.after, `${name}.after`, missing);
		if (before !== undefined && after !== undefined)
			return subtract(after, before);
	}
	const news = change("news");
	const bulletins = change("bulletins");
	if (news === undefined || bulletins === undefined)
		return { status: "withheld", missing };
	return {
		status: "compared",
		changesPP: { news: points(news), bulletins: points(bulletins) },
		differencePP: points(subtract(news, bulletins)),
	};
}
