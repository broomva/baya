"""Independent driver. Every worker lives for exactly one attempt."""
from fractions import Fraction
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RUN = HERE / "run.ts"


def pinned(path, expected):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f"Changed fixture {path.name}")
    return json.loads(data)


flow = pinned(HERE / "flow.json", "c4227628d619b865e3c341f1576c104b5eea62a9f6bd7244e51876e70b843b55")
hours = pinned(ROOT / "examples/hours.json", "ecb019752b0f6821d336b0dcb35f8b3352247df7dfc69789340b59cade2603cd")


def invoke(*args, payload=None):
    return subprocess.run(args, input=json.dumps(payload), text=True, cwd=ROOT,
                          capture_output=True, timeout=10)


def same(a, b):
    return json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


def initialize(db):
    db.execute("CREATE TABLE effects (id TEXT PRIMARY KEY, digest TEXT, body TEXT)")
    db.execute("CREATE TABLE audit (action TEXT, operation TEXT)")
    for action in ("INSERT", "UPDATE", "DELETE"):
        row = "OLD" if action == "DELETE" else "NEW"
        db.execute(f"""CREATE TRIGGER log_{action} AFTER {action} ON effects
                      BEGIN INSERT INTO audit VALUES ('{action}', {row}.id); END""")


def writes(db):
    return list(db.execute("SELECT action,operation FROM audit ORDER BY rowid"))


def worker(path, crash):
    # Validate even on a hit. No stored output crosses a failed check.
    request = json.load(sys.stdin)
    attempt = invoke("bun", RUN, "step", payload=request)
    if attempt.returncode:
        if "Invalid or unauthorized" in attempt.stderr:
            raise SystemExit(41)
        raise RuntimeError(attempt.stderr)
    value = json.loads(attempt.stdout)
    key = value["receipt"]["operation"]
    digest = value["receipt"]["digest"]
    db = sqlite3.connect(path)
    with db:
        db.execute("BEGIN IMMEDIATE")
        old = db.execute("SELECT digest,body FROM effects WHERE id=?", (key,)).fetchone()
        if old and old[0] != digest:
            raise SystemExit(42)
        if not old:
            db.execute("INSERT INTO effects VALUES (?,?,?)", (key, digest, attempt.stdout))
    if crash:
        os._exit(43)  # Commit succeeded, response never reached the caller.
    print(old[1] if old else attempt.stdout)


def expected(step, folder):
    data = json.loads(json.dumps(hours))
    data["news"]["after"]["hits"] = step["hits"]
    path = Path(folder) / "input.json"
    path.write_text(json.dumps(data))
    cli = invoke("bun", ROOT / "src/cli.ts", path)
    cli.check_returncode()

    def rate(window):
        return Fraction(window["hits"], window["total"])

    changes = {k: 100 * (rate(v["after"]) - rate(v["before"])) for k, v in data.items()}
    delta = changes["news"] - changes["bulletins"]
    if any(n.denominator != 1 for n in changes.values()):
        raise ValueError("Fixture must use whole percentage points")
    result = json.loads(cli.stdout)
    if not same(result, dict(status="compared", changesPP={k: int(v) for k, v in changes.items()},
                             differencePP=int(delta))):
        raise ValueError("Independent arithmetic disagrees with CLI")
    direction = "rose by" if delta > 0 else "changed by"
    return result, f"News minus bulletins {direction} {delta} percentage points. Causes remain unknown."


def verify(folder):
    path = Path(folder) / "effects.sqlite"
    with sqlite3.connect(path) as db:
        initialize(db)
    grant = flow["grant"]
    steps = flow["steps"]
    direct = invoke("bun", RUN)
    direct.check_returncode()
    baseline = json.loads(direct.stdout)
    if len(baseline) != 2 or len({s["anchor"] for s in steps}) != 2:
        raise ValueError("Expected two anchors")

    def attempt(step, access=grant, code=0):
        result = invoke(sys.executable, "-I", __file__, "crash" if code == 43 else "run",
                        path, payload=dict(step=step, grant=access))
        if result.returncode != code or (code and result.stdout):
            raise RuntimeError((result.returncode, result.stderr))
        if not code:
            return json.loads(result.stdout)

    def effects():
        with sqlite3.connect(path) as db:
            return list(db.execute("SELECT id, body FROM effects ORDER BY rowid"))

    attempt(steps[0], code=43)
    committed = effects()
    if len(committed) != 1:
        raise ValueError("Interruption was not after commit")
    rejected = []
    for name, step, access, code in [
        ("conflict", dict(steps[0], anchor=steps[1]["anchor"]), grant, 42),
        ("denied", steps[0], dict(grant, allowed=False), 41),
        ("expired", steps[0], dict(grant, now=grant["expiresAt"]), 41),
        ("revision", steps[0], dict(grant, revisions={"notices": "r2"}), 41),
    ]:
        attempt(step, access, code)
        if effects() != committed:
            raise ValueError("Rejected attempt changed storage")
        rejected.append(name)

    resumed = [attempt(steps[0]), attempt(steps[1])]
    snapshot = effects()
    if not same(attempt(steps[1]), resumed[1]) or effects() != snapshot or snapshot[:1] != committed:
        raise ValueError("Duplicate changed a receipt")
    stored = [json.loads(body) for _, body in snapshot]
    with sqlite3.connect(path) as db:
        log = writes(db)
    if log != [("INSERT", step["operation"]) for step in steps]:
        raise ValueError("Unexpected effect history")
    if not same(stored, resumed) or not same(resumed, baseline):
        raise ValueError("Restart changed receipts")
    prose = []
    for step, value in zip(steps, stored, strict=True):
        result, text = expected(step, folder)
        if value["receipt"]["study"]["anchor"] != step["anchor"] or not same(value["result"], result):
            raise ValueError("Wrong window or result")
        prose.append([value["prose"], text])
    print(json.dumps(dict(attempts=4, receipts=len(stored), duplicates=len(log)-len(steps), writes=log,
                          differencesPP=[v["result"]["differencePP"] for v in stored],
                          rejected=rejected, prose=prose)))


if __name__ == "__main__":
    if len(sys.argv) == 3:
        worker(sys.argv[2], sys.argv[1] == "crash")
    else:
        with tempfile.TemporaryDirectory() as folder:
            verify(folder)
