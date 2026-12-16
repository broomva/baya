#!/usr/bin/env bash
set -euo pipefail
: "${BSTACK_ROOT:?Set BSTACK_ROOT to a bstack checkout}"
: "${BSTACK_CORRECT:?Set BSTACK_CORRECT to the correct.py entry point}"
test "$(cat CLAUDE.md)" = '@AGENTS.md'
test -s AGENTS.md
test -s METALAYER.md
python3 -I -B "$BSTACK_CORRECT" check
bash "$BSTACK_ROOT/scripts/compute-lambda.sh" --strict --human --config=.control/rcs-parameters.toml
python3 -I "$BSTACK_ROOT/scripts/feature_map_check.py" --base 0000000000000000000000000000000000000000
python3 -I scripts/contracts.py
python3 -I scripts/test_contracts.py
