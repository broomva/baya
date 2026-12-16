# Can a second runner recover a committed result?

Run from the repository root with Bun and Python 3.12 (standard library only).

```sh
bun evaluation/portable/run.ts
python3 -I evaluation/portable/verify.py
```

The first command uses one in-memory [ledger](../../docs/observations.md).
The second pins the bytes of [the flow](flow.json) and [the counts](../../examples/hours.json)
by SHA-256, drives a fresh Bun process per attempt and checks the arithmetic
CLI against Python fractions. Both paths use the same study and permission
validator. Only the arithmetic oracle and orchestration are independent.

The two synthetic anchors use 25/50 and 15/50 for the second news count.
The other three windows are fixed. Each eligible item counts once. The study
digest covers the anchor, exclusions and a hash of all four windows.
The two results describe separate scenarios. They cannot establish a trend.

## Interruption control

The only effect counted is inserting a receipt in a disposable local SQLite
database. Its primary key is the operation ID. A transaction compares the
study digest before returning an existing row. The first worker exits with
code 43 immediately after commit, before acknowledgment. Another process
opens the same database, revalidates access and recovers that row. Both
anchors run twice. Four planned attempts leave two rows and zero extra
inserts. SQLite triggers log every insert, update and delete on the receipt
table. A replacement control detects two inserts even when one row survives.
JSON comparisons preserve the distinction between false and zero. The pinned
fraction oracle requires whole percentage points.
Four additional negative probes must return no receipt and leave
storage unchanged (conflicting anchor under one ID, denial, expiry, wrong revision).

The harness checks the whole resumed output against the in-memory baseline,
then compares the numeric fields against the CLI and independent oracle.
A local snapshot runner also executed the Python command with exit 0.
Both local command outputs for that verification had SHA-256
`32288d8f73a4f2b47ddceda02bf524f808224d27c29769868f29c372f0f9f6d1`.

## Reading the prose

Apply the [assessment guidance](../../.agents/skills/assess-windows/SKILL.md)
to each pair independently. Require news minus bulletins, correct direction
and magnitude in percentage points, and no causal inference. Reject a bare
“20% increase” or “the policy caused it” even when the numeric JSON passes.

| Anchor | CLI wording                               | Independent wording               | Manual judgment              |
| ------ | ----------------------------------------- | --------------------------------- | ---------------------------- |
| Jan 2  | +20 after subtracting the bulletin change | News minus bulletins rose by 20   | Both pass all three criteria |
| Jan 9  | 0 after subtracting the bulletin change   | News minus bulletins changed by 0 | Both pass all three criteria |

These are abbreviated readings of the emitted sentences. Both explicitly
limit causal conclusions. Reassess when wording changes. This small check
covers fixed templates and assumes comparable coding and complete windows.

## Reuse boundary

Reuse the existing validator and arithmetic, plus this restart test for new
runners. The ledger alone forgets operations at process exit. The database
survives worker exit until the harness removes its temporary directory.
This tests a lost response after commit, with trusted local files and caller
grants. It gives no guarantee for remote effects, power loss or concurrent
writers. The clock is synthetic and advances only when the caller changes
it. No service, durable runtime backend or scheduler is required.
