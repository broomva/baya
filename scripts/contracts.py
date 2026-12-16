"""Check the development contract without executing workflow text."""
import json
from pathlib import Path

import yaml

policy = yaml.safe_load(Path(".control/policy.yaml").read_text())
if policy.get("ci_watch", {}).get("enabled") is not True or policy.get("ci_heal", {}).get("enabled") is not False:
    raise SystemExit("Require explicit watch and repair policies")
workflow = yaml.safe_load(Path(".github/workflows/check.yml").read_text())
jobs = workflow["jobs"]
commands = {
    "check": "bun run check",
    "security": "bun run security",
    "autonomy": "bun run autonomy",
    "stability-check": "bash scripts/governance.sh",
}
governance = policy["auto_merge"]["gates"]["governance"]
if set(governance["required_checks"]) != set(commands) or set(jobs) != set(commands):
    raise SystemExit("Expected four verification jobs")
if governance["required_strata"] != ["A", "B", "C"]:
    raise SystemExit("Missing independent review stratum")
if policy["runtime"]["external_effects"] is not False:
    raise SystemExit("Replay must stay offline")
if workflow["permissions"] != {"contents": "read"}:
    raise SystemExit("Workflow requires read-only permissions")
for name, command in commands.items():
    job = jobs[name]
    if any(k in job for k in ("if", "continue-on-error", "permissions")):
        raise SystemExit(f"Unexpected override in {name}")
    if not any(step.get("run") == command and not ({"if", "continue-on-error"} & step.keys())
               for step in job["steps"]):
        raise SystemExit(f"Missing required step for {name}")
package = json.loads(Path("package.json").read_text())
if package.get("private") is not True or any(
    package.get(key) for key in ("dependencies", "optionalDependencies", "peerDependencies")
):
    raise SystemExit("Keep package publication disabled and runtime dependency-free")
print("Development contract verified")
