# Releasing cxm-agent-plugin

One tag publishes to **two channels**, from one version:

- **Marketplace** (Claude + Codex) — both agents install the plugin **straight from this git
  repo**, so there is no upload: CI fast-forwards the `release` branch and cuts a GitHub Release.
- **npm** — the `cxm` CLI is published as `@cloudexmachina/cxm` so `npx @cloudexmachina/cxm …`
  works with **no repo access**. CI runs `npm publish --provenance`, but **only if the repo
  variable `NPM_PUBLISH` is `true`** — until then the npm step skips and the marketplace release
  is unaffected.

Publishing a version therefore means: bump the version in every manifest, tag the commit, push.
CI does the rest.

## Layout

| File | Read by | Holds |
| --- | --- | --- |
| `.claude-plugin/marketplace.json` | Claude **and** Codex | the `cxm-marketplace` marketplace and its plugin list |
| `plugin/.claude-plugin/plugin.json` | Claude | Claude's plugin metadata |
| `plugin/.codex-plugin/plugin.json` | Codex | Codex's plugin metadata (`interface`, skills path) |
| `plugin/hooks/hooks.json` | both | cost nudges + the PATH shim, resolved via `${CLAUDE_PLUGIN_ROOT:-$PLUGIN_ROOT}` |
| `plugin/commands/cxm.md` | Claude | the `/cxm` slash command, also what `cxm setup` copies |
| `plugin/skills/` | both | the skills |

The marketplace entry uses `"source": "./plugin"`: an install copies that directory only, so the
tests, the CI, the docs and the release tooling stay in the repository. The same directory is the
npm package root, so both channels ship the same files. Codex reads the same `.claude-plugin/marketplace.json`
and takes its per-plugin metadata from `plugin/.codex-plugin/plugin.json`.

`plugin/package.json` is the single source of truth for the version. `scripts/sync-version.mjs`
copies it into the three manifests. The prepare-release workflow runs it right after `npm version`,
so the manifests are always part of the release commit.

## Cutting a release

A release runs in CI, because `main` only moves through a reviewed, green PR:

1. **Start it.** In the Actions tab, run **prepare-release** and pick `patch`, `minor` or `major`
   (or `make patch|minor|major`, which starts the same workflow through `gh`). It bumps
   `plugin/package.json` and the manifests on `bump/vX.Y.Z`, and its run summary links the PR to open.
   The bump commit is made through the GitHub API, so GitHub signs it, as `main` requires.
2. **Open, review and merge the PR.** It holds only the version bump. The organization does not
   let workflows open pull requests, so a person opens it, and that starts CI.
3. **The merge publishes.** **tag-release** sees a version on `main` with no tag, tags it, and
   starts **release.yml** on the tag.

A tag pushed with the workflow token starts no other workflow, so tag-release starts release.yml
explicitly (`gh workflow run`).

Other targets: `make validate`, `make test`, `make version`. Both run with no agent installed:
`scripts/validate-manifests.mjs` checks the Claude and the Codex manifests, and the Codex one has
no official validator at all. `claude plugin validate` runs beside it when that CLI is present,
as a second opinion on the half it covers.

## What CI does

`.github/workflows/release.yml` fires on any `v*` tag and:

1. checks the tag matches `plugin/package.json`,
2. checks every manifest carries that same version (`scripts/sync-version.mjs --check`),
3. checks the manifests are structurally sound (`scripts/validate-manifests.mjs`),
4. runs the test suite,
5. fast-forwards the **`release` branch** to the tagged commit,
6. cuts a GitHub Release with generated notes,
7. publishes the `cxm` CLI to npm with provenance — **only when `NPM_PUBLISH` is `true`** (else skipped).

Claude Code updates an install only when the version string changes, so a merge to `main`
without a version bump reaches no one. Users who track `release` get tagged versions only. Point
conservative installs at it:

```bash
claude plugin marketplace add https://github.com/cxmlabs/cxm-plugin.git   # then: claude plugin marketplace update
codex plugin marketplace add cxmlabs/cxm-plugin --ref release
```

## The npm channel

The `cxm` CLI publishes to npm as **`@cloudexmachina/cxm`** on the same tag, publicly
(`publishConfig.access: public`), with a provenance statement that links each version to its
workflow run. One-time setup:

1. **The npm organisation `cloudexmachina`** owns the `@cloudexmachina` scope.
2. **First publish, by hand, with 2FA.** npm sets up trusted publishing only on a package that already
   exists, and a token that bypasses 2FA is not an option. From a clean checkout of the `v0.1.0` tag, an
   org owner runs `npm publish --access public` and enters the 2FA code. Leave `NPM_PUBLISH` unset for
   this tag, so the workflow cuts the GitHub release and skips npm.
3. **Then switch to trusted publishing.** On npmjs.com, the package's trusted publisher is this
   repository, workflow `release.yml`, environment `npm`, with direct publish and dist-tag **not**
   allowed. The GitHub environment `npm` accepts only `v*` tags. The repo variable `NPM_PUBLISH` is
   `true`. Every later version is **staged** from CI through GitHub OIDC, with provenance and no
   stored token.
4. **Approve each staged version.** It goes live only when an npm org owner approves it with 2FA, on
   npmjs.com or with `npm stage list` then `npm stage approve <id>`. `npm stage reject <id>` discards
   it, and a rejected version number cannot be reused.

`npx @cloudexmachina/cxm …` always resolves the latest published version; a global `npm i -g
@cloudexmachina/cxm` pins until updated. The first session of a marketplace install (or `npx @cloudexmachina/cxm@latest install`) puts a `cxm` launcher in `~/.local/bin`
that runs the newest installed plugin copy, and **never replaces a `cxm` it did not create**. When another
`cxm` shadows it, the session start tells the agent to call the launcher by its path and names the
`rm` command for a file of ours, or the `npm uninstall -g` command for an npm install.

## Versioning

Semver, starting at **0.1.0**, shared by the Claude and Codex manifests — one plugin, one number,
whichever agent installs it.

- **patch** — skill wording, prompt tuning, bug fixes, hook tweaks
- **minor** — new skill, new command, new hook, anything a user would notice
- **major** — a breaking change to the CLI surface or to how the plugin is installed

## Checking a release landed

```bash
npx @cloudexmachina/cxm@latest --version          # the npm version
npx @cloudexmachina/cxm@latest install --no-login  # moves Claude Code and Codex to it
claude plugin list; codex plugin list              # both show the installed version
```
 To try an unpushed change first, add the marketplace from a
local path — `claude plugin marketplace add "$PWD"` or `codex plugin marketplace add .` — install,
then remove both when done.
