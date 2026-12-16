# Following a finding through a correction

Run `bun run findings` and inspect the JSON from the [offline example](../examples/findings.ts).
News mentions rise from 10/50 to 25/50 (+30 points). Bulletins rise from
6/30 to 9/30 (+10 points). Correcting the second news window to 15/50
leaves both changes at +10 points.

- `original` retains the accepted +20 point contrast and versioned parents.
- `corrected` shows zero. Only `news.after`, `contrast` and `summary` ran again.
  The two reviewed descendants now need review, even if a future correction
  leaves the numeric answer unchanged.
- `sibling` retains its accepted daily break. The summary still lists the
  excluded copy `mirror`. Repeating the corrected run changes nothing.

## Define the graph

Construct `new FindingGraph(definitions)` from [the findings module](../src/findings.ts).
Each node has a unique ID, an operator version and an ordered list of parent IDs.
The constructor resolves forward references and rejects cycles, unknown parents,
duplicate edges and invalid operator shapes.

| Operator       | Parents and behavior                                                                                                                                                                     |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `input/v1`     | No parents. Keeps a [run receipt](observations.md) and any pinned interpretation rows.                                                                                                   |
| `contrast/v1`  | Four inputs in news before, news after, bulletins before, bulletins after order. Calls replay only with observed counts. Any other state withholds the comparison and travels in `gaps`. |
| `discovery/v1` | One or more inputs and a [daily plan](discovery.md). Retains absent days and incomplete observations. The first grant must also cover the series.                                        |
| `bundle/v1`    | One or more findings. Carries gaps, exclusions and dissent through shared ancestors once per input ID. Never pools counts or infers independent support.                                 |

Numeric operators require matching known units, identity rules, questions,
protocols and scopes. The caller assigns window roles and judges comparability.
For `interpretation/v1`, provide the exact ordered rows for the split from
[lineage replay](../evaluation/lineage/replay.ts). The new `rowsDigest` parameter
pins their JSON bytes, changing the split receipt digests. Regenerate older
split receipts before use. Both judgments remain available on the input.

## Run, review and revisit

Pass complete input and grant maps keyed by input ID to `graph.run(inputs, grants)`.
Every run rechecks permissions and evidence before committing changes, including
on cache hits. Each input needs a distinct operation. A reused operation cannot
change digest. Supply a fresh operation for a correction or intentional reversal.

Each version is a SHA-256 digest of the node ID, operator, ordered parent IDs
and versions, normalized discovery options when present, and the input operation
and study digest when present. A changed version starts with a null review.
`graph.review(id, version, decision, grants)` sets the current decision to
`accepted` or `disputed` for that exact current version. `graph.read(version, grants)`
returns a detached snapshot after checking access to every original input revision.
Follow its parent versions to retrieve the underlying receipts.

History lasts for the lifetime of this in-memory graph. It retains the latest
decision per version. Callers must supply trustworthy current access and time
on every call. The fixed grants in the example model synthetic time. Hashes
detect mismatches but cannot authenticate a source or authorize access.
