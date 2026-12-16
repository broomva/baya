import { readFileSync } from "node:fs";
import { replay } from "./replay";

const args = process.argv.slice(2);
if (args.length !== 1) {
	console.error("Usage: bun run replay <input.json>");
	process.exit(2);
}
try {
	const input = JSON.parse(readFileSync(args[0], "utf8"));
	console.log(JSON.stringify(replay(input)));
} catch (error) {
	console.error(error instanceof Error ? error.message : "Invalid input");
	process.exitCode = 1;
}
