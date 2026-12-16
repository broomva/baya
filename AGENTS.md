# Working on Baya

Read README.md and examples/flow.ts first. Keep examples and tests synthetic.
Use Bun and Biome. Run bun install --frozen-lockfile and bun run check.
Run bun examples/flow.ts and verify +20, zero and a withheld comparison.

Keep src/replay.ts pure. Put file access and output in src/cli.ts.
Keep judgment in study instructions and orchestration in portable examples.
Test receipt changes against explicit expected values, including corrections,
missing windows and invalid counts. Preserve deterministic output.
Do not introduce network calls, telemetry, secrets or machine-specific paths.
