# Copilot instructions

This repository is Elastic's official Claude Code plugin (`elastic/claude-plugin`).
It bundles skills, hooks, and agents into a single `.claude-plugin/plugin.json`
manifest. These instructions apply when reviewing pull requests.

The skills, integration-contract and release sections below are duplicated from
the root `AGENTS.md`, because Copilot code review reads this file and not that
one. Change them in both files together.

## Do not review `skills/**`

**`skills/**` is vendored dependency content. Do not raise findings about it.**

Skills are authored in `elastic/agent-skills-sandbox`, promoted to
`elastic/agent-skills`, and synced into this repository by automation. This repo
only redistributes them. A fix applied here is overwritten by the next sync, so
a finding against skill content cannot be acted on in this PR — it has to be
filed upstream against `elastic/agent-skills-sandbox`, where skills are
authored.

This holds however the change looks. Sync PRs are large and touch many skill
files, and their content is often prose, examples, CLI invocations, or API
mappings that read like reviewable source. Treat all of it as dependency code:
do not comment on correctness, accuracy, completeness, consistency, security
posture, or style of anything under `skills/**`, and do not comment on an
upstream decision to add, change, or remove a skill.

The one exception is this repo's own integration contract with those files:

- `.claude-plugin/plugin.json` listing a skill directory that does not exist, or
  omitting one that does.
- A sync that breaks `claude plugin validate --strict .`, lint, or tests.

Raise those against the manifest or the repo tooling, not against skill content.

## What to review

Findings should concern files this repo actually maintains, for example:

- `hooks/**` — hook implementations and their tests (`hooks/*.test.ts`).
- `scripts/**` — `generate-skills-list.sh`, `cut-release-branch.sh`.
- `.github/workflows/**` — CI, changelog, and the release/backport/tag chain.
- `.claude-plugin/plugin.json` — the manifest. The `skills` array is generated
  by `scripts/generate-skills-list.sh`, so do not review its ordering or
  formatting; do flag an entry that does not match the directories on disk, per
  the integration contract above.
- `test/**` — repo tests. Note tests live in `test/`, not `tests/`: the plugin
  validator treats a top-level `tests/` directory as hooks test code.
- `.mcp.json` — ships to customers on `stable` and sets which MCP endpoints the
  plugin connects to. Treat a changed endpoint as security-relevant.
- Root tooling config — `package.json`, `eslint.config.js`, `jest.config.ts`,
  `tsconfig.json`, `renovate.json`.

## Review priorities

- Prioritize correctness and operational safety over style.
- Focus on problems introduced or exposed by the pull request.
- Explain the concrete failure scenario and user impact of each finding.
- Prefer localized fixes over unrelated refactoring.

## Release and branching invariants

Violations here are worth flagging; the branching rules are load-bearing.

- `stable` is what Claude's plugin system serves customers. It must never
  contain `package.json` or a lockfile.
- Release and backport PRs merge with a merge commit — never squash, rebase, or
  cherry-pick. `main` and `stable` must share the exact `release: vX` commit, or
  `cut-release-branch.sh` refuses the next release.
- Never merge `stable` into `main`.
- `plugin.json` `version` is owned by the Release workflow, not bumped by hand.

## Conventions

- AI-assisted commits use `Assisted-by:` trailers, not `Co-Authored-By:`,
  following the Linux kernel convention adopted at Elastic.
- `CHANGELOG.md` is keep-a-changelog with an `[Unreleased]` section, generated
  by CI from PR titles. Manual edits are rarely needed.
