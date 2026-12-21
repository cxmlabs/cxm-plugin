<!-- bmad:context -->
<!-- Verified 2026-10-02 against 5623e6e. Managed by bmad-project-context; edits inside this block are replaced on refresh. Keep anything you want preserved outside the markers. -->

# cxm-plugin

Claude Code / Codex plugin that answers cloud cost and savings questions from live CloudExMachina
data. Plain ESM Node (>= 22), zero runtime and dev dependencies, tested with `node:test`. The
plugin is three pieces: markdown skills under `plugin/skills/`, the `cxm` CLI they shell out to
(`plugin/bin/cxm.js` → `plugin/src/`), and hooks in `plugin/hooks/hooks.json`. Tickets are
`CLO-nnnn` in Linear.

`plugin/` is the only directory that ships. The marketplace installs it (`"source": "./plugin"`),
and it is the root of the `@cloudexmachina/cxm` npm package. Everything else in the repository —
tests, CI, docs, release tooling, development skills — stays in the repository and never reaches a
user. Put a file in `plugin/` only when an installed plugin reads it.
Design rationale and runbooks live in `docs/`. The benchmark harness and run corpus are in the
separate private `cxm-plugin-benchmark` repository.

## Policy

- Never push to `main`; open a pull request. A pushed `v*` tag publishes in one workflow —
  release branch, GitHub Release, npm — with no staging registry in between.
- Keep the package dependency-free — `plugin/package.json` declares no `dependencies` or
  `devDependencies`, and tests, release tooling and the CLI all run on stdlib. Vendor a few lines
  before adding a package.
- `plugin/package.json` is the only place the version is written. Never hand-edit the version in
  `plugin/.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, or
  `plugin/.codex-plugin/plugin.json` — the prepare-release workflow runs `npm version` and then
  `scripts/sync-version.mjs` to sync them, and
  CI and the release workflow both fail otherwise.
- Never introduce a customer, partner, or vendor name into product-facing text — skill prompts
  under `plugin/skills/`, anything the CLI prints, anything a hook emits. Say "your team", "this
  workspace", "your organization". Attribution belongs in metadata only: `author` in the plugin
  manifests and `owner` in `.claude-plugin/marketplace.json`.
- Every backend host derives from the one base URL stored at setup. A hostname written anywhere
  but `plugin/src/lib/urls.js` and `plugin/src/lib/prompt.js` is a second source of truth that staging and local
  development then disagree with; `test/structure.test.js` refuses it.
- Neither harness is the primary one. No development step may require one of them: `make test` and
  `make validate` are the contract, and both run with no agent installed. A tool that exists for
  one harness only — `claude plugin validate` has no Codex equivalent — is an extra opinion on top
  of a check this repository owns, never the check itself.
- A field added to one plugin manifest is added to the other in the same change.
  `test/structure.test.js` holds `name`, `version` and `description` together, and holds Codex's
  declared skills path to the directory Claude discovers by convention.
- The CLI computes nothing. It authenticates, shapes a query and prints the answer; joins,
  aggregation, ranking and derived figures belong in the analytics layer behind one query or one
  endpoint. A number computed on a laptop is a second implementation of a number the platform
  publishes. `plugin/src/AGENTS.md` holds the boundary and names the two places that break it today.
- Name the capability, not the service behind it. The plugin ships as readable text, so an
  internal technology named in a comment, a prompt, or CLI output tells a customer what runs
  inside the platform. The query format is the exception, because a skill that cannot say `cubejs`
  cannot write a query. `test/structure.test.js` holds a word list.
- The release path has a human owner. `.github/`, `scripts/sync-version.mjs`,
  `scripts/validate-manifests.mjs` and `plugin/scripts/install-cxm-shim.sh` need an SRE review — see
  `.github/CODEOWNERS` for why.

## Where things are

- The CLI, and which `lib` module to reach for before writing a request or a URL: `plugin/src/AGENTS.md`
- The shape a skill must have, and what the structural test refuses: `plugin/skills/AGENTS.md`
- How to run the suite, and what the structural tests refuse: `test/AGENTS.md`
- The release gates and the user-facing shim: `scripts/AGENTS.md`
- Release mechanics: `docs/releasing.md`
- Plugin hooks are one file for both harnesses, `plugin/hooks/hooks.json`, and each command resolves
  `${CLAUDE_PLUGIN_ROOT:-$PLUGIN_ROOT}` so the same line works under Claude and Codex. A command
  that names one placeholder only fails silently at runtime, because hook output goes nowhere a
  user sees. `test/manifests.test.js` is what catches it.
- These instructions load once per harness and are written once. Codex reads `AGENTS.md`
  directly; `.claude/CLAUDE.md` is a one-line `@../AGENTS.md` import and holds no content of its own
  (a `CLAUDE.md` at the plugin root fails `claude plugin validate --strict`). A rule written in it is a
  rule Codex never sees.
- Benchmark harness and run corpus: the separate private `cxm-plugin-benchmark` repository

## Running and verifying

- `make test` (= `node --test`) runs the suite; `make validate` runs
  `scripts/validate-manifests.mjs` + `sync-version.mjs --check`, then the real
  `claude plugin validate . --strict` and `claude plugin validate plugin --strict` when the
  `claude` CLI is present.
- `.github/workflows/ci.yml` runs the two cheap checks and then the suite on every pull request,
  on Node 22 and 24. A red 22 with a green 24 means the `engines` floor is wrong, not the code.
- Release: run the **prepare-release** workflow (or `make patch|minor|major`). It pushes the
  version-bump branch and links the PR to open; merging it tags and publishes (`docs/releasing.md`).
- There is no linter or formatter configured; match the surrounding file instead. The parse sweep
  in `test/structure.test.js` is what covers files no test imports.

## Conventions that differ from defaults

- Write all text in ASD-STE100 Simplified Technical English: code comments, documents, Linear
  tickets, commit messages and pull request text. Short sentences, active voice, one instruction
  per sentence, one word for one meaning. No metaphor, idiom or humour. Agents read this text and
  execute it, and an agent cannot ask what a sentence meant.
- Every comment we publish is one line, 25 words at most. State the defect and the fix, or the
  fact. Reviewers reject longer comments, so a long one does not get read and the work of writing
  it is lost.
  - One inline review comment is one line. `file:line` carries the location, and the code is the
    evidence — never paste the code back.
  - One reply to a reviewer is one line. Name what changed and the commit SHA, or name the fact
    that refutes the remark.
  - One finding in a summary comment is one table row. No heading per finding, no code fence.
  - Anything longer belongs in the pull request body or a linked document, and the one-line
    comment points at it. The pull request body stays under one screen.
  - The rule governs published comments only. A local report keeps whatever structure it needs.
- Commit subjects are `scope: what the change does (CLO-nnnn)` — lowercase, imperative, the ticket
  identifier last when there is one. Pull request titles match.
- ESM everywhere (`"type": "module"`); standalone scripts are `.mjs`.
- Adding an entry to `plugin/` means adding it to `plugin/package.json` `files`, or `npx`
  installs ship without it while marketplace installs work. The structural test holds the two
  lists equal. `plugin/LICENSE` is a copy of `LICENSE`, and the structural test holds them equal.
- Locally installed agent state is not tracked: `.claude/` except the `.claude/skills` link and
  `.claude/CLAUDE.md`, `.codex/`, `_bmad/`, `_bmad-output/` and `.agents/skills/bmad-*/`. BMAD
  installs its skills for each harness (`--tools claude-code,codex`). Through the link, both
  installs write the same `.agents/skills/bmad-*/` folders, and `_bmad/` is the state they read.
  Anything meant to ship goes in `plugin/skills/`, which both harnesses load from.
- Development skills live in `.agents/skills/<name>/SKILL.md`. They help to work on this
  repository and never ship. Codex reads `.agents/skills/`. Claude Code reads `.claude/skills/`,
  and `.claude/skills` is a tracked link to `../.agents/skills`, so one copy serves both harnesses.
  Do not run `cxm setup` in this repository: it installs the shipped skills into the same folder.
- This repository is public, so a development skill is public too. It uses only what this
  repository shows: code, tests, CI, release and manifests. A skill that names or reads a private
  system (the platform source, the knowledge base, the benchmark, an internal URL, a customer
  tenant) goes in the private `cxm-plugin-benchmark` repository.
- Before you pull the commit that adds the link, move a local `.claude/skills/` folder out of the
  clone. Git replaces the ignored folder with the link and deletes its files without a warning.

<!-- /bmad:context -->

## API and MCP

Decided on 2026-11-24. `docs/api-and-mcp.md` gives the reasons and an example of each call.

- A purely deterministic operation uses the CxM API, through the `cxm` command.
- An operation that needs thinking, to format its input or to interpret its output, uses the central
  authenticated CxM MCP.
- To write a query from the output of `cxm analytics schema` is not thinking: the query uses
  `cxm analytics query`. A lookup by key, such as a list price, uses `cxm api GET`. An answer that
  needs interpretation still goes to the central CxM MCP.
- Prefer a CxM integration to a local call.

## Claude-only reply renderer

`plugin/hooks/visuals.js` is a Claude Code hooks module, named from
`plugin/.claude-plugin/plugin.json` through `plugin/hooks/visuals.json`. Codex reads
`plugin/hooks/hooks.json` only, so keep command hooks there and keep `modules` out of it.
`claude plugin test plugin` runs `plugin/hooks/visuals.test.tsx`; CI has no `claude`, so run it
before you push a change to the module or to `plugin/src/lib/viz.js`.
