# Recording an observation

A reviewer chooses sources and defines a question, protocol version, counting
unit and identity rule before collecting counts. Record the source revisions
and exclusions even when the measured count is zero.

```ts
import { RunLedger, uniqueDocuments } from "./src/observations";
import { study, access } from "./examples/study";

const ledger = new RunLedger();
const receipt = ledger.run("first-window", study, access);
console.log(uniqueDocuments(receipt.study)); // 0
```

Use the library subpath `baya/observations` or the relative imports above.
The [example](../examples/study.ts) is synthetic. It counts documents whose
notice IDs are distinct. The caller must actually apply the rule before
supplying counts. The library cannot deduplicate an aggregate or establish
the provenance of a source. A null identity, an unknown unit, a mention
count or incomplete observation cannot establish a unique document count.

| Observation | Interpretation                                                       |
| ----------- | -------------------------------------------------------------------- |
| missing     | No record was available. No count.                                   |
| restricted  | Access to a measurement was restricted. No count.                    |
| partial     | Count in the available denominator, smaller than the expected total. |
| simulated   | Explicit hypothetical count and denominator.                         |
| observed    | Count in the complete denominator, including measured zero.          |

Recording even a restricted status requires permission to record that fact.
The trusted caller supplies the current grant, permitted revisions and clock
on **each** invocation. Use UTC ISO timestamps with seconds or milliseconds.
The anchor must precede or equal capture. Capture cannot be in the future.
At expiry the grant stops working. The ledger checks exact scope and revisions
before returning anything. It cannot revoke copies already returned.

Use one operation ID per intended run, including a distinct ID per anchor or
correction. The in-memory ledger retains the original check time and expiry
on an identical retry. Reusing an ID with different study inputs throws.
A new ledger starts empty. There is no persistent store or implicit clock.

The digest is lowercase SHA-256 over UTF-8 JSON of the normalized Study in
[the implementation's field order](../src/observations.ts). Source IDs must
be unique and are sorted. Exclusions are a sorted set. Parameters are a flat
map of finite numbers, booleans and strings with keys sorted before JSON
serialization. Timestamps retain their spelling. Use only declared fields.
Operation ID and access checks are separate from the study digest.
The digest detects input changes within a ledger and supplies no signature.
