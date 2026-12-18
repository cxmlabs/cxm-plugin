<!-- bmad:context -->
<!-- Verified 2026-10-02 against 5623e6e. Managed by bmad-project-context; edits inside this block are replaced on refresh. Keep anything you want preserved outside the markers. -->

## scripts/

The development and release tooling. Nothing here ships: the shim the plugin installs on a user's
machine is `plugin/scripts/install-cxm-shim.sh`. The release gates and the shim are owned by
`@cxmlabs/sre` in `.github/CODEOWNERS`, because weakening a gate and deleting it are the same act.

## Where things are

- `sync-version.mjs` — copies the `plugin/package.json` version into the three manifests. The
  prepare-release workflow runs it after `npm version`; `--check` fails instead of writing, and that
  is what CI and the release workflow use.
- `validate-manifests.mjs` — structural check of the marketplace manifests for the case where the
  `claude` CLI is absent: a renamed plugin, a manifest that stopped parsing, a declared path that
  no longer exists.
- `plugin/scripts/install-cxm-shim.sh` — run by the `SessionStart` hook and by `install`. It writes the `cxm` launcher
  into `~/.local/bin`, which runs the newest plugin copy of either agent at each run. It replaces only
  its own launcher or an older symlink of ours, never a foreign `cxm`.

## Known pitfalls

- A script an installed plugin runs goes in `plugin/scripts/`, not here. This directory does not ship.
- `install-cxm-shim.sh` runs on every session start of every install. It must stay silent and
  fast, and must never fail a session.

<!-- /bmad:context -->

- `schema-snapshot.mjs` — `make schema` refreshes `test/fixtures/cxm-schema.json`. `test/skill-schema.test.js` imports its extractor.
