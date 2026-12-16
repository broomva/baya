"""Run the public example with only runtime files and a fresh home."""
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

bun = shutil.which("bun")
if not bun:
    raise SystemExit("Bun is required")
with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    for name in ("src", "examples"):
        shutil.copytree(name, root / name)

    def snapshot():
        return {p.relative_to(root): p.read_bytes() for p in root.rglob("*") if p.is_file()}

    def run(*args):
        return subprocess.run([bun, *args], cwd=root, env={"HOME": folder},
                              check=True, capture_output=True, timeout=10).stdout

    before = snapshot()
    lines = run("examples/flow.ts").splitlines()
    expected = [
        {"status": "compared", "changesPP": {"news": 30, "bulletins": 10}, "differencePP": 20},
        {"status": "compared", "changesPP": {"news": 10, "bulletins": 10}, "differencePP": 0},
        {"status": "withheld", "missing": ["news.after"]},
    ]
    # JSON preserves the distinction between boolean false and numeric zero.
    if lines != [json.dumps(row, separators=(",", ":")).encode() for row in expected]:
        raise SystemExit("Unexpected receipts")
    for _ in range(2):
        if run("src/cli.ts", "examples/hours.json") != lines[0] + b"\n":
            raise SystemExit("CLI mismatch")
    if snapshot() != before:
        raise SystemExit("Runtime changed files in the temporary workspace")
    print("Three receipts verified, CLI repeatable, fixture tree unchanged")
