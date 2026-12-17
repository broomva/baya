# Replaying an offline source inventory

Use Bun 1.4.2 from the repository root. The examples need no dependency
install, network connection, provider key or scheduler.

```sh
bun run inventory
bun examples/inventory-step.ts museum | bun examples/inventory-step.ts
bun examples/inventory-step.ts river | bun examples/inventory-step.ts
bun test tests/inventory.test.ts
```

The first command reports both synthetic studies. The pipelines each emit
a registry, synthetic grant and first step into a fresh process, which returns
one checkpoint and report. The demonstration uses simulated transport with
invented records. “Observed” refers only to counting those supplied records.

| April 2031 | Two required roots on April 12                                     | April 13                                                          |
| ---------- | ------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Museum     | 0/1 and 0/1 report an opening before 09:00 UTC. Both report 09:30. | Missing expected update, restricted observer, comparison withheld |
| River      | 1/1 and 1/1 report above 100 cm at datum D at noon.                | Missing expected update, restricted observer, comparison withheld |

The reprint adds no family. These are document counts. No physical measurement,
causal inference or safety recommendation follows from them.

## Executable contract

See [registry and step types](../src/inventory.ts), [full examples](../examples/inventory.ts)
and [failure tests](../tests/inventory.test.ts). Import `baya/inventory` or the
relative source. An orchestrator can resume using JSON alone.

```ts
import { begin, advance, inspect } from "./src/inventory";
import { scenario } from "./examples/inventory";

const { registry, grant, steps } = scenario("museum");
const initial = begin(registry, grant);
const saved = advance(initial, steps[0], grant);
const restored = JSON.parse(JSON.stringify(saved));
const again = advance(restored, steps[0], grant); // identical operation
const next = advance(again, steps[1], grant);
console.log(inspect(next, grant).windows);
```

The stdin runner accepts exactly one of `registry` or `checkpoint`, plus
`access` and an optional single `step`. Omit the step to inspect. Persist
only the returned checkpoint in trusted storage. Supply fresh access on
every call. On error retain the prior checkpoint. Replay the same operation
and payload after a lost acknowledgment. Every new attempt, including a
retry or fallback, gets a new operation ID. A changed payload under a used
ID fails. Atomically replace the saved checkpoint before requesting more.
Use one writer. There is no built-in persistence or cross-writer locking.

- **Plan.** Pin version, question, scope, required families, source revisions,
  expected author, read or status-only access and ordered provider routes.
  One root per family. A mirror declares its root and shares the family.
  Use disjoint, ordered, closed-to-collection intervals [start, end) in UTC
  with seconds or milliseconds. A manifest lists expected IDs per source and window.
  Null means unknown. An empty array declares an empty frame.
- **Step.** Select source and zero-based window, current route and cursor
  (initially null). A page supplies candidate IDs, optionally full records
  and reviews, and an explicit next cursor or null. Follow the report's
  route and cursor. A null cursor alone cannot prove completion. Inspect
  status and pageEnd. Never reuse a cursor on a different route.
- **Recovery.** A malformed record or unresolved candidate remains in
  samples. A targeted `item` response can retry that ID without advancing
  the cursor, even after page end. Use `{"kind":"itemUnavailable","id":"notice"}`
  for a failed item request. It consumes only that item's retry allowance
  and the common request budgets. A pending retry can still receive a
  restriction or a cooldown after pagination stops. A provider `backoff` blocks every route
  on that provider until its UTC deadline. Other providers can proceed.
  Consecutive `unavailable` attempts exhaust the route's retry allowance
  before fallback from a fresh cursor. No fallback from `restricted`.
  Request and partition caps bound the journal. The page size limit rejects
  oversize inputs. Repeated nonempty sets of item IDs and normalized bodies or any cursor cycle
  stop that route without claiming exhaustion. Preserve every accepted page.
- **Evidence.** Each observation retains source context, operation, capture
  time, original candidate and issue. Verification checks ID, revision,
  author, publication partition, body and any dated metric. Only explicit
  parent IDs resolved in the same partition give direct links. Unresolved
  parents stay missing. Thread context alone gives no parent. Direct parent cycles are rejected. Unresolved IDs stay in samples but cannot count toward partial coverage or resolve parents. The highest
  verified item revision wins. Compare it with the highest failed revision
  for the same item and author across all routes. Only a higher failed
  revision blocks that verified entry. A stub cannot erase it. Same-revision snapshots retain the review
  and newest metric independently of arrival order. Conflicting revisions,
  reviews or same-time metrics fail. Rebuild under a new registry revision
  for publication corrections. A source/item pair belongs to one partition,
  including candidate IDs and predeclared manifests.
- **Decision.** A unique exact quote anchors the supplied review. Inspect
  UTF-16 offsets (exclusive end) and the UTF-8 body hash. A verified record
  can still lack a judgment. Full coverage needs explicit end, all and only
  expected IDs, no unresolved items and a reviewed positive denominator.
  Observed zero counts actual nonmatches. A reviewed subset can be partial.
  An empty frame, unknown frame or missing page cannot establish zero.
  Inspect status alongside the [ledger observation](observations.md).
  The window requires all roots, ignores mirrors and sends duplicate text across
  roots or conflicting answers to review. No automatic majority rule.
- **Permission.** A caller supplies trusted time and permission for every
  pinned revision, even on identical retries. Status-only permission admits
  a restricted marker only. Denied access throws. The journal contains raw
  synthetic content. Checksums detect changes, not forgery. This interface
  cannot protect files, revoke prior output or authenticate caller assertions.

The bounded journal is reconstructed on each call. Use it for small offline
fixtures. A report creates fresh RunLedger receipts with current check times.
The observation digest binds the registry, partition history and status.
The checkpoint digest commits to the registry and ordered events. There is
no live collection, persistent provider coordination or discovery of hidden
copies. A provider's end marker and supplied manifest cannot establish that
the real world has been enumerated. See the [review rubric](../.agents/skills/assess-sources/SKILL.md)
and [historical backfill playbook](backfill.md) for judgment outside code.
