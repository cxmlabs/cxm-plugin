# Changelog

This project follows [Semantic Versioning](https://semver.org/). Before 1.0, a minor version can
change or remove commands and skills; a patch version only fixes. Only the latest version gets
fixes, including security fixes.

## Unreleased

- GitHub Actions guidance: before the agent ranks a change, it reads the workflow definitions and the run and job records, or an export that you supply. It prices a duplicate or a superseded run only from that evidence. When it cannot read the records, it names the records that it needs and leaves the saving unmeasured. It keeps the set of checks that block a merge, and it asks you to accept each change to that set.
- GitHub Actions job merges: the agent proves each merge that it proposes from past runs. It computes the run time of the merged job in each run, gives the median with its spread, and gives the share of runs that bill at least one minute more than the plan claims. It gives the estimate of a finding as the saving only when its plan is the merge that the finding models.
- `cxm-cost-of-change`: the CI minutes of one run come from the dataset `github_workflow_jobs`. The dataset holds no row for each job run. It groups the jobs that completed in the 30 days before its last nightly build by organization, repository, workflow path, base job name, SKU and event. For each group, it gives the count of jobs, the billed minutes, and the median and the 95th percentile of the run time. For one organization, repository, workflow path, base job name and SKU, the agent divides the billed minutes by the count of jobs. The result is the average billed minutes of one job in one run. Without that dataset, the agent derives the CI minutes from the workflow costs, as before.
- `/cxm-agent-plugin:connect` asks one question to pick the sources: GitHub first, then AWS, the other cost sources, and the tools for fixes and reports apart. The setup questions come after the pick. It names only an account or organization ID that you gave or that `.cxm/connect-plan.json` holds. It does not connect again an AWS account that is already connected and healthy, and it repairs one that fails its check.
- `cxm price --datasource`: lists the datasources with a published rate, then the dimensions and units of one datasource, and prints the published rate of one dimension. With no published rate it prints `result: no_rate_found`.
- `cxm price --service gce`: returns the hourly and monthly list price of a Google Cloud Platform machine type (predefined E2, N1, N2 and N2D). It takes no `--count` and no `--hours`. It ignores `--os`, `--engine`, `--deployment` and `--tenancy`, and says so on stderr. An organization with no Google Cloud Platform datasource gets `result: no_gcp_datasource`.
- Cost hook after a Terraform edit: it finds the `machine_type` of a Google Cloud Platform resource, takes its region from `zone`, and gives the `cxm price --service gce` command. The example command is now `cxm price --service <service> --instance-type <type> --region <region>`, with the region the scan found.
- `/cxm-agent-plugin:connect` and the `cxm-connect` skill: one entry point to connect a cloud or a tool, the first time or later. It checks the session, reads the discovery result when it exists, skips what is already connected, and connects only after your "yes".
- `cxm-connect-aws`: writes the standard CloudExMachina Terraform module next to your code, shows the plan and the permissions it grants, applies only after your "yes", and suggests a commit. It never commits.
- `cxm install`: after a sign-in in a terminal, when no cloud is connected, it says what comes next and, on Enter, opens Claude Code or Codex on the connect command. With `--yes`, without a terminal, after a failed sign-in or when a cloud is connected, it prints the command to run.
- `cxm connect values|register|open`: prints the values for the integration code, registers an AWS connection and checks it, and opens the connection page of a Git host or a tool.
- `cxm cost-result`: computes the amounts, totals and grades of a cost-of-change result from its tagged lines.
  It prints what moves and, apart, what might move after the merge.
  `CXM_COST_RESULT_FILE=<file>` also writes its JSON block to that file.
- `cxm-cost-of-change`: lists the lines of a code change first, then gives one range in dollars per month, with each amount from `cxm cost-result`.
- Telemetry: full-mode content and crash reports replace more credential forms, from one shared list
  (`docs/privacy.md` lists them).
- `cxm mcp`: lists the tools of the hosted CxM MCP and calls one of them, with the session of `cxm login`.
- Telemetry: each `cxm cost-result` run sends one event with the shape of the result, and no content unless you set `CXM_TELEMETRY=full`. `docs/privacy.md` lists its fields.

- Auto-update: the installer asks once whether to keep the plugin up to date. On yes, Claude Code's
  plugin auto-update is on for the CXM marketplace and Codex is refreshed at a session start, once a
  day. A `cxm` command says, at most once a day, when a newer version is out.

- Charts and diagrams: the agent draws bar, line, column, pie and diverging charts, with totals
  and an optional table, and mermaid architecture diagrams colored by service family. It accepts
  the chart and cloud-diagram blocks of the CloudExMachina chat. `cxm viz` prints one as text;
  `--color` adds colors in a terminal. In Claude Code the plugin draws the blocks in color in the
  reply; a `cube-chart` block runs its query with your session first. The `rich_visuals` setting
  turns the in-reply drawing off.

- A read is repeated after HTTP 502, 503 or 504, at most five times, except the `cxm context` search. A write is sent once.
- `cxm install`: one command, `npx @cloudexmachina/cxm@latest install`, installs the plugin into
  Claude Code and Codex, signs in, and on a re-run updates to the latest version.
- Releases run in CI: a `patch|minor|major` dispatch opens the version-bump PR; merging it tags,
  releases on GitHub, and stages the npm version for a 2FA approval.
- `cxm resolve` and the skills read the asset map and the asset cost by the published names, `asset_map` and `asset_id`.

## 0.1.0 — first public release

- 16 skills for Claude Code and Codex: cost drivers, savings opportunities and their lifecycle,
  waste, savings hunt, commitments, cloud topology and context, workload context, repository
  graph, cost of change, architecture review, service limits, tickets and finding reports.
- `cxm` CLI: `setup`, `login`, `whoami`, `analytics schema`, `analytics query`, `price`, `context`,
  `resolve`, `scan`, `report-opportunity`, `api`, `uninstall`.
- Cost hooks after Terraform and CloudFormation edits and after `aws` create or resize commands.
  Decline them with `cxm setup --no-hooks`.
- Browser sign-in with OAuth 2.0 + PKCE for any CloudExMachina organization.
- Pseudonymous usage analytics: command events, and one metadata-only summary per session that used CXM.
  Share session content with `CXM_TELEMETRY=full`; opt out with `CXM_TELEMETRY=0`. See [docs/privacy.md](docs/privacy.md).
- Requires Node.js 22 or later.
