# Finding changes before looking at events

Run `bun run discover` for a synthetic report and a missing-day control.
The [example](../examples/discovery.ts) builds daily observations from
notice counts. The library entry point is `baya/discovery`.

## Two independent inputs

1. Call `discover(receipts, plan, access)` with daily [run receipts](observations.md).
   Fix inclusive UTC dates (YYYY-MM-DD) and a positive threshold in percentage
   points before examining the event list. The caller supplies current access.
   The detector rechecks study digests, permission, source revisions and
   design consistency. It never accepts an event list. Preserve the plan and
   original receipts. A digest alone cannot authenticate a source.
2. Call `groupEvents(events)` separately. Each event needs a unique ID,
   label, UTC date, source and revision. Group only by exact date. Sort dates
   and IDs for reproducibility. Sharing a date establishes no common cause.

Use one receipt per UTC day for the same question, protocol, scope, source
revisions, parameters, exclusions, unit and identity rule. Only the anchor,
capture time and observation may vary. Each day must represent comparable
sampling. The caller must check independence, including prior exposure.
Dates outside the requested range, duplicate dates and mixed designs are
errors. Use at least four days. The detector enumerates the requested range,
including both boundaries. A missing date or any observation other than
observed withholds the **entire** estimate and lists the gaps. An observed
zero remains usable. A complete flat series has an estimate with no breaks.

## What counts as a candidate

For each possible split with two days on either side, sum the counts and
denominators on each side separately. Subtract the earlier pooled rate from
the later one. Label the split with the first later day. Compare the absolute
change rounded to six decimal places against the inclusive threshold.
Each qualifying split retains all four supporting dates, counts, denominators,
operation IDs and digests. The report pins the common study design once.

The two-day rule is an illustrative detector. It can flag a transient spike
or multiple adjacent splits from one shift. There is no significance test,
confidence interval or automatic choice of threshold. A reviewer should
inspect overlapping samples and test sensitivity before interpreting a break.

## Alignment and review order

Call `align(groups, discovery, toleranceDays)` on the two outputs. The join
keeps **every** pair within the explicit nonnegative whole-day tolerance,
including ties. Lag equals break date minus event date. Negative values
put the break before the event. A group or break with no partner survives
once. If the estimate is withheld, event-only rows indicate unavailable
comparison, not evidence against a relationship.

The queue puts matches first for inspection, then unmatched breaks and
unmatched events. Larger absolute changes precede smaller ones. Shorter
absolute lag breaks ties, then earlier break and event dates. This ordering
is a review preference. It supplies no causal probability.

In the nine-day example a 40-point threshold finds +60 points on January 4
and −50 on January 7. At one day of tolerance the January 3 notices match
the first break. The second break and January 9 event remain unmatched.
Removing January 5 withholds both estimates.
