"""Advisory guard for direct Bash operations in supporting hosts."""
import json
import re
import sys

try:
    command = json.load(sys.stdin)["tool_input"]["command"]
    if not isinstance(command, str) or not command.strip():
        raise ValueError
except (KeyError, TypeError, ValueError):
    print("Invalid Bash request", file=sys.stderr)
    sys.exit(2)

guards = {
    "package publication": r"\b(?:bun|npm|pnpm|yarn)\s+publish\b",
    "force push": r"\bgit\s+push\b[^;&|\n]*\s(?:-f\b|--force\b|\+\S)",
    "commit check bypass": r"\bgit\s+commit\b[^;&|\n]*\s-n\b",
    "check bypass": r"\bgit\s+(?:push|commit)\b[^;&|\n]*\s--no-verify\b",
}
for reason, pattern in guards.items():
    if re.search(pattern, command):
        print(f"Blocked {reason}. Run local checks and submit a branch for review.", file=sys.stderr)
        sys.exit(2)
