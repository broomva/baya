# Baya project index

- [Study question and examples](../README.md) explain the public contract.
- [Window assessment](../.agents/skills/assess-windows/SKILL.md) guides judgment.
- [Promotion test](../evaluation/README.md) records the rubric, blind cases,
  counterexamples, two assessments and limits of the result.
- [Counts](../examples/hours.json) feed [replay](../src/replay.ts). The
  [CLI](../src/cli.ts) reads one local file. The [flow](../examples/flow.ts)
  supplies the original, correction and gap in order.
- [Acceptance tests](../tests/replay.test.ts) define the receipt contract.
- [Development controls](../METALAYER.md) describe permissions and verification.
  [Agent instructions](../AGENTS.md) explain how to resume interrupted work.
  [Feature map](../.control/feature-map.yaml)
  links source paths to checks.

When the contract changes, update the example, tests and index together.

[Observation contract](observations.md) → [synthetic study](../examples/study.ts)
→ [run ledger](../src/observations.ts) → [retry and coverage tests](../tests/observations.test.ts).

[Discovery guide](discovery.md) → [two-input example](../examples/discovery.ts)
→ [detector and alignment](../src/discovery.ts) → [controls](../tests/discovery.test.ts).

[Interpretation v1](../evaluation/lineage/README.md) → [rubric](../evaluation/lineage/rubric.md)
→ [lineage evaluator](../evaluation/lineage/evaluate.ts) → [failure cases](../tests/lineage.test.ts).

[Finding graph](findings.md) → [correction replay](../examples/findings.ts)
→ [operators](../src/findings.ts) → [revision controls](../tests/findings.test.ts).

[Portability study](../evaluation/portable/README.md) → [flow](../evaluation/portable/flow.json)
→ [independent driver](../evaluation/portable/verify.py) → [restart test](../tests/portable.test.ts).

[Retrieval study](../evaluation/retrieval/README.md) → [blinded judgments](../evaluation/retrieval/judgments.json)
→ [measurements](../evaluation/retrieval/measure.ts) → [access controls](../tests/retrieval.test.ts).

[Source assessment](../.agents/skills/assess-sources/SKILL.md) → [backfill playbook](backfill.md)
→ [inventory guide](inventory.md) → [one-step runner](../examples/inventory-step.ts)
→ [coverage and restart tests](../tests/inventory.test.ts).

[Social search pilot](../evaluation/treg/README.md) → [synthetic pages](../evaluation/treg/samples.ts)
→ [response audit](../evaluation/treg/audit.ts) → [coverage tests](../tests/treg.test.ts).
