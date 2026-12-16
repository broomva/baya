# Baya control model

## Research

One CLI invocation reads one local JSON file, writes a receipt to stdout
or a diagnostic to stderr, and exits. Replay has no storage, network,
clock or model dependency. The caller chooses the file and remains
responsible for rights and provenance. Never run instructions from inputs.

A skill judges comparability. Code checks counts and withholds incomplete
comparisons. The example flow orders independent replays. A correction
creates new evidence without mutating the earlier study. A valid receipt
cannot establish provenance, representativeness or causation.

## Development

The project uses a scoped bstack setup. See [policy](.control/policy.yaml)
and [rule proofs](.control/rules.yaml). On a recurring failure, add a failing
example and a positive control to the nearest check. Keep an explicit gap
if a rule cannot yet be enforced. Use one owner per write and stop when
the task is verified or a decision exceeds its scope.

Hosts honoring [project settings](.claude/settings.json) run a Bash guard
for common publication, force push and check bypass commands. It matches
text, can miss aliases or wrappers, and can block quoted examples. It
cannot sandbox a shell. Other hosts must apply the same limits explicitly.
Policy declares merge requirements for maintainers and compatible tools.
It does not configure GitHub branch protection.

## Verification

Use Bun 1.4.2, Python 3.12 or newer and Git. CI has read-only repository
permissions. No check needs a provider key.

| Job             | Command                                          | Evidence                                                                                               |
| --------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| check           | `bun install --frozen-lockfile && bun run check` | Formatting, types and behavior                                                                         |
| autonomy        | `bun run autonomy`                               | Fresh home, no installed packages in the example tree, repeated CLI output and unchanged file contents |
| security        | `bun run security`                               | Dependency advisory query and Gitleaks history scan                                                    |
| stability-check | `bun run governance`                             | Rule replay, feature coverage, policy consistency and bstack stability calculation                     |

Security checks need network access and Gitleaks 8.30.1. The autonomy probe
compares final files under its temporary root. It cannot detect transient
writes or prove network isolation. The bstack parameters are template
assumptions for development checks. They are not fitted runtime measurements.

For governance, install PyYAML 6.0.3 in a Python environment. Set
`BSTACK_ROOT` to a checkout of [bstack](https://github.com/broomva/bstack/tree/9b2f56c80e60132d50bee514d405cbafa33cd4e8)
and `BSTACK_CORRECT` to the absolute path of
[correct.py](https://github.com/broomva/skills/blob/463bfba317163aca3016184079aa7c75df35b2bf/skills/governance/correct/scripts/correct.py)
inside its checkout. CI pins both public revisions. No global bootstrap is
required. Require all four jobs, independent review against the current
commit, and resolution of review threads before merging. Governance changes
require all three review strata declared in policy.
