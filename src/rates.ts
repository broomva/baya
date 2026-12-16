type Fraction = { numerator: bigint; denominator: bigint };

export function subtract(a: Fraction, b: Fraction): Fraction {
	return {
		numerator: a.numerator * b.denominator - b.numerator * a.denominator,
		denominator: a.denominator * b.denominator,
	};
}

// Scale to millionths of a percentage point before rounding the exact ratio.
export function points({ numerator, denominator }: Fraction) {
	const magnitude = numerator < 0n ? -numerator : numerator;
	const rounded = (magnitude * 100_000_000n + denominator / 2n) / denominator;
	return Number(numerator < 0n ? -rounded : rounded) / 1_000_000;
}
