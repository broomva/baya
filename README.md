# Baya

Baya is an offline research engine. Its first example asks whether mentions
of library opening hours became more common in news reports than in bulletins.

Run the synthetic study with Bun 1.4.2. No install is needed for replay.

```sh
bun run replay examples/hours.json
bun examples/flow.ts
```

The first command prints one JSON receipt. The second prints the original,
a correction and a missing window, one receipt per line.

| Window |        News |  Bulletins |
| ------ | ----------: | ---------: |
| Before | 10/50 (20%) | 6/30 (20%) |
| After  | 25/50 (50%) | 9/30 (30%) |

News rose 30 percentage points and bulletins rose 10. Subtracting the
bulletin change from the news change gives **+20 percentage points**.
Correct the second news count to 15/50 and both changes become 10 points.
The difference is now zero. Omit that window and Baya reports
`{"status":"withheld","missing":["news.after"]}`. A gap cannot establish zero.
These counts describe coverage. They cannot explain why it changed.

## Assess the comparison

The [window assessment](evaluation/README.md) tests a judgment that arithmetic
cannot settle. Did an earlier announcement already affect the baseline?
Replay the two synthetic assessments with
`bun evaluation/score.ts evaluation/first.json evaluation/second.json`.
Run `python3 -I evaluation/verify.py` to check the pinned inputs independently.
Both commands work offline. Python 3 is also required for the full test suite.

## Replay your own counts

Use the shape in [hours.json](examples/hours.json). Each window records
items mentioning opening hours (`hits`) and all eligible items (`total`).
Supply safe integers with 0 ≤ hits ≤ total and a positive total.
Omitted groups or windows produce a withheld receipt. Malformed windows,
including null, throw an error. The CLI sends errors to stderr and exits
nonzero. Extra fields are ignored.

```ts
import { replay } from "./src/replay";
import study from "./examples/hours.json";

const receipt = replay(study);
if (receipt.status === "compared") console.log(receipt.differencePP);
```

Rates use each window's own denominator. Changes and their difference
use exact fractions until the final conversion to percentage points. Each
result rounds to six decimal places, with ties away from zero.

## How to extend a study

1. **Skills guide judgment.** Define eligible items, decide what counts as
   a mention and assess whether the windows are comparable. Record why a
   correction was warranted. The example assumes these decisions are made.
2. **Code enforces invariants.** [Replay](src/replay.ts) validates counts,
   identifies gaps and computes the contrast without modifying its input.
3. **A portable flow orders the work.** [The example](examples/flow.ts)
   supplies three inputs to the same function. Any runner can reproduce
   that sequence using local JSON. No service, model or credentials are needed.

## Contributing

Run `bun install --frozen-lockfile` for development tools, then
`bun run check` for Biome, TypeScript and the tests. CI runs the same commands.
Keep examples synthetic. Licensed under [MIT](LICENSE).

## Working with agents

Start with [AGENTS.md](AGENTS.md) and the [project index](docs/knowledge-index.md).
Use [the assessment skill](.agents/skills/assess-windows/SKILL.md) to decide
whether a comparison is meaningful. Run `bun run demo` to see the evidence
and `bun run autonomy` to check a fresh, dependency-free run with Python 3.
The [control model](METALAYER.md) explains the four verification jobs,
optional development tooling and permission boundaries.

## Recording evidence

[Typed observations and run receipts](docs/observations.md) pin a study to
its source revisions, permissions and measurement rules. Use this API before
interpreting counts. The original arithmetic CLI accepts plain counts and
does not check access or infer coverage.

## Finding candidate breaks

Run `bun run discover` to find changes in a synthetic series before matching
them to dated events. The [discovery guide](docs/discovery.md) explains the
threshold, missing-day control, inclusive tolerance and review order.

## Reviewing accounts and copies

Run `bun run lineage` to replay the [garden notices study](evaluation/lineage/README.md).
Inspect cited model and reviewer decisions side by side, including dissent,
family-level support and a separate held-out disagreement rate.

## Following a correction

Run `bun run findings` to trace how a revised news count changes the library
contrast from +20 percentage points to zero. The [finding graph](docs/findings.md)
keeps the earlier receipt and shows which reviews need another look.

## Replaying after interruption

Run `python3 -I evaluation/portable/verify.py` to [compare runners](evaluation/portable/README.md)
after a worker commits its first result and exits before acknowledgment.

## Evaluating retrieval

Run `bun evaluation/retrieval/measure.ts` to compare exact, lexical and
hybrid search. The [retrieval study](evaluation/retrieval/README.md) lists
errors, local costs and the checks required before citing a passage.

## Auditing a source inventory

Run `bun run inventory` for synthetic museum and river reports.
The [inventory guide](docs/inventory.md) shows how to resume one page at
a time. The [backfill playbook](docs/backfill.md) covers source selection,
fallbacks and blind spots. No live adapters are included.
