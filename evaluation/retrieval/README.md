# Which passages should a reviewer inspect?

Run `bun evaluation/retrieval/measure.ts` from the repository root. It lists
false positives and misses as query/passage pairs. Check the raw
[cases](cases.json) and [judgments](judgments.json) before interpreting a score.

## Design

A separate Codex reviewer saw only the 12 queries and 12 synthetic notices.
The reviewer marked every passage that directly supported the full request,
allowing paraphrases and rejecting contradictions, missing details and mere
topic overlap. Three queries have no supporting passage. One has two.
The reviewer saw neither scores nor ranking rules. We froze the English
fixtures and [scorer](rank.ts) before labeling and pinned their bytes and the
resulting judgments in [the evaluator](measure.ts).

Every method scans all notices, keeps positive scores only and returns at
most two results, breaking ties by ascending ID. Exact requires a contiguous
sequence of whole words. Lexical requires at least half of query tokens in
the passage and ranks by token coverage. Hybrid adds seven hand-written
synonym mappings and a one-point exact phrase bonus. The author knew the
examples when choosing synonyms. This is a single-reviewer diagnostic,
with no held-out estimate or embedding model.

| Method  | Correct | False positives | Misses | Precision | Recall |
| ------- | ------- | --------------- | ------ | --------- | ------ |
| Exact   | 3       | 0               | 7      | 100%      | 30%    |
| Lexical | 9       | 9               | 1      | 50%       | 90%    |
| Hybrid  | 10      | 10              | 0      | 50%       | 100%   |

Precision divides correct hits by all returned hits. Recall divides them by
ten relevant pairs. Hybrid recovered the dawn ferry paraphrase (q10) and
added a wrong-day museum result (q4). Both broader methods ranked a skating
prohibition first for a query about permission (q7).

## Cost and decision

Each method made 144 scoring calls. On one local Bun 1.4.2 run the median
times for all 12 queries were 4.58, 4.11 and 4.37 ms respectively. The timer covers
search with graph reads, access checks and ranking, excluding setup, pin
checks and grading. Each median follows one warmup and uses 21 fresh
collections with empty caches. Timing varies by host. No network calls,
external index or paid inference were needed.

Keep the exact baseline and use broader matching only to suggest candidates.
Defer an external retrieval adapter. The extra relevant hit came with an
extra error, and these timings give no evidence of a scale bottleneck.
Reconsider after a larger blinded study with fixed latency and error budgets.

## Access and citations

The [test collection](shelf.ts) uses one immutable graph and one scope.
Search follows the bundle's versioned edges to input receipts. The whole
bundle must still be readable before a cached result can leave the collection.
A direct read checks just its source. Losing one revision blocks the bundle
while other authorized documents remain individually readable.

Hits carry an ID, version and score. A trusted reviewer must separately
accept a unique verbatim span at that version. The span check establishes
textual presence only. It cannot verify meaning or authenticate a reviewer.
Revocation gates future reads through this interface. It cannot recall
prior output or protect the public synthetic files on disk.
