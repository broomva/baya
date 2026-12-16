# Window assessment candidate 1

**Repeated failure under test.** A complete archive can contain responses
to an earlier announcement. In both synthetic settings a reviewer who uses
only completeness accepts a contaminated baseline. A second shortcut counts
a recommendation in quotation marks as the narrator's own view.

## Coverage review

The [original rubric](https://github.com/broomva/baya/blob/4a5c44b899f6579917a1ccde17964e67923165b5/.agents/skills/assess-windows/SKILL.md)
covers eligibility, coding, comparable periods, missing counts and limits
on causal conclusions. It leaves earlier exposure, common origin and
speaker attribution implicit.

I searched the [public catalog revision](https://github.com/broomva/skills/tree/d036d53697df4cf000d91b7f9171d8c58bc05512)
for quotation, endorsement, baseline contamination and window comparability.
To reproduce the inventory of 128 skill files in that repository, run

```sh
revision=d036d53697df4cf000d91b7f9171d8c58bc05512
git ls-tree -r --name-only "$revision" | grep -Ec '(^|/)SKILL[.]md$'
git grep -inE 'quotation|endorsement|baseline contamination|comparable windows|window comparability|assess-windows' "$revision" -- '*SKILL.md'
```

The literal matches concerned quotation formatting. I also checked nearby
skills by purpose. [Checkable](https://github.com/broomva/skills/blob/d036d53697df4cf000d91b7f9171d8c58bc05512/skills/governance/checkable/SKILL.md)
structures verification, [Checkit](https://github.com/broomva/skills/blob/d036d53697df4cf000d91b7f9171d8c58bc05512/skills/research/checkit/SKILL.md)
handles intake, [Citable](https://github.com/broomva/skills/blob/d036d53697df4cf000d91b7f9171d8c58bc05512/skills/publishing/citable/SKILL.md)
addresses citation, and [Skillify](https://github.com/broomva/skills/blob/d036d53697df4cf000d91b7f9171d8c58bc05512/skills/tooling/skillify/SKILL.md)
describes skill extraction. None of these four descriptions supplied the
joint judgment. This targeted search can miss synonyms. The candidate
extends the existing skill in place.

## Repeat the assessment

1. Fix the question and key before requesting answers. Give two independent
   reviewers only [the brief](brief.md), [cases](cases.json) and
   [the rubric](../.agents/skills/assess-windows/SKILL.md) in fresh contexts.
   Keep the key and prior answers hidden. Use a different harness for the
   second review. Never supply private inputs.
2. Run `bun evaluation/score.ts first.json second.json` from the repository
   root with the two new sheets at those paths. A mismatch, missed case,
   extra case or empty explanation holds that sheet. Inspect the explanation
   for each decision. The scorer only verifies labels and presence of text.
3. Require both sheets to pass and a reviewer to confirm uncertainty is
   meaningful. A disagreement requires adjudication and another blind run.
   Keep evidence for the exact version. Changing the rubric, brief, cases
   or answer key invalidates the recorded comparison.
4. For the checked-in run use `bun test tests/promotion.test.ts` and
   `python3 -I evaluation/verify.py`. These replay evidence offline. They
   do not invoke a model or establish independence by themselves.

## What to look for

- Bakery notes span two days or six weeks. Observatory logs span one night
  or three months. Neither a short nor a long period determines the answer.
- Compare 01 and 05. Withhold 02 and 06 for earlier exposure even with full
  collection. Withhold 04 and 08 for missing material. Abstain on 03 and
  07 until dates or source lineage resolve independence.
- In 05 a narrator records someone else's recommendation. In 07 the narrator
  explicitly agrees. The unresolved source relationship in 07 still blocks
  the window comparison. Ambiguous fragments in 03 and 08 stay unclear.

A pass is evidence for a separate release review. It does not authorize
publishing, prove performance outside the fixtures or measure improvement
over the original skill.

## Recorded assessment

Two fresh contexts received the same blind packet. [Codex](first.json) and
[Gemini Vertex](second.json) each matched all eight decision, reason and
stance triples. Both identified the early announcements in 02 and 06 and
requested timing or authorship evidence in 03 and 07. Each distinguished
05 from 07 and left 08 unattributed. No reviewer saw the expected labels
in the supplied packet. A duplicate sheet cannot pass as a second opinion.
The [input hashes](inputs.json) bind this run to the reviewed materials.
The fixed suite is small and public. Use unseen cases before generalizing.
