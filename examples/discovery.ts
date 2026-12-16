import { align, discover, groupEvents } from "../src/discovery";
import { RunLedger } from "../src/observations";
import { access, study } from "./study";

const ledger = new RunLedger();
const rows = [1, 1, 1, 7, 7, 7, 2, 2, 2].map((count, index) => {
	const day = `2025-01-0${index + 1}`;
	return ledger.run(
		day,
		{
			...study,
			anchor: `${day}T00:00:00Z`,
			observation: { kind: "observed", count, denominator: 10 },
		},
		access,
	);
});
const plan = { start: "2025-01-01", end: "2025-01-09", thresholdPP: 40 };
const changes = discover(rows, plan, access);
const control = discover(
	rows.filter((_, i) => i !== 4),
	plan,
	access,
);

const groups = groupEvents([
	{
		id: "a",
		day: "2025-01-03",
		source: "calendar",
		revision: "1",
		label: "Reading room notice",
	},
	{
		id: "b",
		day: "2025-01-03",
		source: "flyer",
		revision: "2",
		label: "Workshop notice",
	},
	{
		id: "c",
		day: "2025-01-09",
		source: "calendar",
		revision: "1",
		label: "Exhibit closes",
	},
]);
console.log(JSON.stringify({ report: align(groups, changes, 1), control }));
