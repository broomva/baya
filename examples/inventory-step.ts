import { advance, begin, inspect } from "../src/inventory";
import { scenario } from "./inventory";

try {
	const example = process.argv[2];
	if (example) {
		if (example !== "museum" && example !== "river")
			throw new Error("Unknown example");
		const { registry, grant, steps } = scenario(example);
		console.log(JSON.stringify({ registry, access: grant, step: steps[0] }));
	} else {
		const input = await Bun.stdin.json();
		if (Object.hasOwn(input, "checkpoint") === Object.hasOwn(input, "registry"))
			throw new Error("Supply exactly one checkpoint or registry");
		const before = input.checkpoint ?? begin(input.registry, input.access);
		const checkpoint =
			input.step === undefined
				? before
				: advance(before, input.step, input.access);
		console.log(
			JSON.stringify({ checkpoint, report: inspect(checkpoint, input.access) }),
		);
	}
} catch (error) {
	console.error(error instanceof Error ? error.message : "Invalid request");
	process.exitCode = 1;
}
