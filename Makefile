# Release helpers. plugin/package.json holds the version. A release runs in CI: prepare-release.yml
# bumps it on a branch and opens the PR (main is protected); merging it runs tag-release.yml,
# which tags the version and starts release.yml.
.PHONY: help test validate schema patch minor major version

help:
	@echo "make patch|minor|major   start prepare-release in CI: it links the version-bump PR to open"
	@echo "make validate            validate the plugin + marketplace manifests"
	@echo "make test                run the test suite"
	@echo "make schema              refresh the schema snapshot of the datasets the skills name (needs a cxm session)"
	@echo "make version             show the current version"

version:
	@node -p "require('./plugin/package.json').version"

test:
	node --test

# Reads the live schema; the skill-schema test then checks every skill field against it.
schema:
	node scripts/schema-snapshot.mjs

# validate-manifests.mjs is the gate, and it checks both harnesses' manifests with no
# agent installed. `claude plugin validate` is an extra opinion when that CLI happens to
# be there; Codex ships no equivalent, so nothing here may depend on either.
validate:
	npm run --silent validate:plugin
	@if command -v claude >/dev/null 2>&1; then claude plugin validate . --strict && claude plugin validate plugin --strict; else echo "claude CLI absent - the manifests were still validated above"; fi

patch minor major:
	gh workflow run prepare-release.yml -f level=$@
	@echo "prepare-release started: open the PR its run summary links, then merge it to publish."
