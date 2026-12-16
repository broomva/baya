"""Independent offline replay of the two recorded judgments."""
import hashlib
import json
from pathlib import Path

folder = Path(__file__).resolve().parent
root = folder.parent


def read(name):
    return json.loads((folder / name).read_text(encoding="utf-8"))


def check(sheet, expected):
    fields = ("decision", "reason", "stance")
    if not isinstance(sheet, dict) or sheet.keys() != expected.keys():
        raise ValueError("Case set mismatch")
    for case, labels in expected.items():
        row = sheet[case]
        if not isinstance(row, dict) or set(row) != {*fields, "uncertainty"}:
            raise ValueError(f"{case} requires three judgments and uncertainty")
        if [row[field] for field in fields] != labels:
            raise ValueError(f"{case} judgment mismatch")
        if not isinstance(row["uncertainty"], str) or not row["uncertainty"].strip():
            raise ValueError(f"{case} missing uncertainty")


if __name__ == "__main__":
    pins = read("inputs.json")
    for name in (".agents/skills/assess-windows/SKILL.md", "evaluation/brief.md",
                 "evaluation/cases.json", "evaluation/expected.json"):
        if hashlib.sha256((root / name).read_bytes()).hexdigest() != pins[name]:
            raise SystemExit(f"{name} changed. Repeat blind assessment before updating pins.")
    expected = read("expected.json")
    if len(expected) != 8 or sorted(expected) != sorted(row["id"] for row in read("cases.json")):
        raise SystemExit("Expected the eight reviewed cases")
    sheets = [read("first.json"), read("second.json")]
    for sheet in sheets:
        check(sheet, expected)
    if sheets[0] == sheets[1]:
        raise SystemExit("Duplicate sheets cannot demonstrate independent assessments")
    print("Two recorded assessments match all eight cases. Release requires separate review.")
