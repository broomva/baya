import { expect, test } from "bun:test";

test("two independent runners agree after loss of the first acknowledgment", () => {
	const result = Bun.spawnSync([
		"python3",
		"-I",
		"evaluation/portable/verify.py",
	]);
	expect(result.exitCode, result.stderr.toString()).toBe(0);
	expect(JSON.parse(result.stdout.toString())).toMatchObject({
		attempts: 4,
		receipts: 2,
		duplicates: 0,
		differencesPP: [20, 0],
		rejected: ["conflict", "denied", "expired", "revision"],
	});
});

test("the verifier detects replacements and distinguishes false from numeric zero", () => {
	const result = Bun.spawnSync([
		"python3",
		"-I",
		"-c",
		`
import runpy, sqlite3
v=runpy.run_path("evaluation/portable/verify.py")
assert not v["same"]({"differencePP":False},{"differencePP":0})
db=sqlite3.connect(":memory:")
v["initialize"](db)
for _ in range(2):
 db.execute("INSERT OR REPLACE INTO effects VALUES ('early','digest','body')")
assert db.execute("SELECT COUNT(*) FROM effects").fetchone()[0]==1
assert v["writes"](db)==[("INSERT","early"),("INSERT","early")]
`,
	]);
	expect(result.exitCode, result.stderr.toString()).toBe(0);
});
