# Interpretation v1 · garden notices

Run `bun run lineage` from the repository root. The replay reads synthetic
files only and writes JSON to stdout. It makes no model calls. The
[versioned rubric](rubric.md) applies the [assessment skill](../../.agents/skills/assess-windows/SKILL.md)
to two questions. Who backs a dawn opening? Can the proposal's origin be
established?

## Study design

Freeze the rubric, [calibration families](calibration.json) and
[reference decisions](reference.json) before introducing the [club family](holdout.json).
Keep the club circular, its mirror and both variants together. No calibration
source or normalized text may recur in the holdout. The split tests a new
source family within one topic. It cannot establish transfer to another topic.

Give two fresh contexts only the skill, rubric and unlabeled accounts.
Keep reference decisions and the other context's answers hidden. Store
[model judgments](model.json) and [reviewer decisions](reviewer.json) separately.
Both roles are automated. Neither is human ground truth. The reference
sheet illustrates the calibration labels and never overrides either role.
The [manifest](manifest.json) pins the exact input bytes with SHA-256.
Repeat the assessment for new evidence or a revised rubric. An updated
checksum by itself cannot establish an independent assessment.

## Reading the report

Each row retains the source, revision, parent, family, text and both answers.
Citations use a unique verbatim passage with zero-based UTF-16 offsets and
an exclusive end. Exact matching verifies location. A reviewer must still
judge whether the passage supports the interpretation.

List parents before children. Each family starts with one root. A copy
must reproduce its parent after NFC normalization, lowercasing and whitespace
folding. A variant has distinct text and must point into the same family.
Family membership is supplied by the fixture. The check cannot discover
unmarked paraphrases or prove that two families are independent.

- **Disagreement** counts different stance labels, different origin labels,
  and their union per non-copy account. The rate divides the union by the
  number of non-copy accounts in that split. A variant is a separate judgment
  opportunity. A reprint retains its answers and dissent flag but adds no vote.
- **Support** counts a family at most once using reviewer decisions. At least
  one endorsement and no opposition qualifies. A family containing both is
  contested and excluded from support. Neutral reports and unclear fragments
  contribute neither endorsement nor opposition.
- **Origin** stays null without a direct creation record or when records
  conflict. A root is the first supplied family member, not proof of invention.
  The evaluator checks record links and quotations. Authentication of any
  supplied creation record belongs to the caller. This fixture supplies none.

The two [run receipts](../../docs/observations.md) bind the source revisions,
excluded copy IDs, rubric and material digest to each disagreement count.
Dates and access are fixed scenario values. Counts describe recorded answers
on fictional texts. They are not estimates of real-world agreement.

## Recorded result

The Codex model and Gemini Vertex reviewer agreed on stance and origin for
all seven non-copy accounts. Both abstained on origin throughout. All 18
citations across nine accounts resolved against the cited revisions.

| Split                | Accounts | Copies excluded | Stance differences | Origin differences | Either |
| -------------------- | -------: | --------------: | -----------------: | -----------------: | -----: |
| Calibration          |        5 |               1 |                  0 |                  0 |    0/4 |
| Held-out club family |        4 |               1 |                  0 |                  0 |    0/3 |

The board contributes one supporting family. Its reprint adds nothing.
The club circular endorses the proposal, its mirror repeats the endorsement
and a later variant reverses it. That family is contested even though both
judges agree on how to read the reversal. The anonymous fragment establishes
no origin.

The [dissent controls](../../tests/lineage.test.ts) deliberately change one
held-out stance and recover 1/3 disagreement. A change confined to a copy
remains visible without affecting the rate. These are test perturbations.
The recorded run contains no label disagreement. This small synthetic study
cannot estimate accuracy or validate a source's independence.
