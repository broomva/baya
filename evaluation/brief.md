# Blind assessment

Read the assess-windows skill and cases.json only. The question is whether
two collections can be compared around the named event as independent
before-and-after evidence. Each design requires complete eligible windows.
Eligibility, coding and sampling are stable unless stated. Judge the
narrator's endorsement separately, even when a comparison fails.

Return a JSON object keyed by case ID. For each case supply exactly:

- `decision` — compare, withhold (known failure), or abstain (unresolved)
- `reason` — eligible, exposure, incomplete, or uncertain
- `stance` — endorsement, quotation, or unclear
- `uncertainty` — short explanation of the remaining limit or missing evidence

Use fresh contexts. Do not consult previous answers or the key. Do not fetch
anything. Report uncertainty even on positive cases. A passing assessment
does not authorize release.
