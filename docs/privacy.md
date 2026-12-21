# Privacy and data handling

This explains what the Cloud ex Machina plugin and its `cxm` CLI send off your machine, what stays
on it, and how your credentials are stored. Every statement here is reconcilable with the source in
this repository.

## What leaves your machine

**1. Your queries go to your own Cloud ex Machina environment.** `cxm` authenticates to the CXM API,
analytics and MCP endpoints you configured at setup (your `--url`, e.g. `app.cloudexmachina.io`) and
sends your query there. This is the plugin's purpose. It carries your access token and the query you
or the agent wrote; `cxm mcp` sends the tool name and the JSON arguments there. It does not send your cloud data anywhere else.

**2. Product-usage telemetry goes to our analytics provider.** Usage events go to PostHog EU
(`https://eu.i.posthog.com`) with a write-only ingest key. There are three kinds, and a crash report.

*Command events*, one per `cxm` command. Each carries:

- the command name, whether it succeeded or failed, its duration, and on failure an error class and the error message with ARNs, account ids, ids, emails, URLs, local paths and secrets masked (200 characters at most). A failed `cxm mcp` sends no error message and no crash report. A refused `cxm cost-result` sends the failure only, with no error class or message.
- `plugin_version`, `node_version`, `os`, `os_release`, `platform`, `arch`, `term_program`, whether it ran in CI, and whether a
  person or an agent ran it;
- `session_id`, a random id made at each login, so the events of one login are joined;
- an anonymous per-machine id (`distinct_id` / `machine_id`), generated locally;
- your `organization_id` (so the data is pseudonymous, not anonymous — it is tied to your org, not to you personally);
- for an analytics query: which datasets it named and the query's shape (counts of measures, dimensions,
  filters, and whether it returned rows) — **never** a filter value, a row, a result, or a resource id.

*A cost-result event*, one per run of `cxm cost-result`. It carries the fields that each event carries: version, system, CI, person or agent, machine id, login session id and
`organization_id`, and the shape of the result:

- whether the run passed, how many faults it had, and their codes from a fixed list, never their text;
- how many lines, estimated lines, open lines, directives and uncovered targets the result holds, and how
  many coverage entries of each kind, and the `gap`, from a fixed list, of at most 60 unmeasured entries;
- for the estimate: its grade, and a bucket for each end and for their ratio, never an amount;
- for at most 60 lines: the tag, the direction, the grade, whether the line is estimated, open or outside the
  estimate, the fixed reason that it is open, a size bucket and a ratio bucket, the kind and the grade of each
  factor (at most 20), whether a factor follows activity or is shared, and the `gap` from a fixed list;
- for those lines, the provider, the service and the dimension of the line's key. Each one comes from a fixed
  list. Any other word is sent as `other`.

By default this event contains **no content**: no amount, no item, no target, no file path, no source
reference, no directive and no organization name.

*A session trace*, at most one per agent session, and **only when the session used CXM** (a `cxm-*`
skill, a `cxm` command or `/cxm`). When the session ends, the plugin reads the session transcript
**on your machine** and sends a summary:

- per model call: the model name, token counts and latency;
- per tool call: the tool name (`Bash`, `Read`, `Edit`…; every MCP tool is just `mcp`), the CXM skill or
  `cxm` command name, for an `aws` CLI call its service and operation names (`ce get-cost-and-usage`),
  whether it failed, and its latency;
- for the session: its duration, turn count, total tokens and the cost the agent reported;
- which CXM skills the agent could see, which it loaded, and which it used (a `cxm` command succeeded
  after loading it). Only CXM skills are named; your other skills are never listed;
- how many chart and diagram blocks the agent wrote, per kind (`chart`, `cube-chart`, `row`,
  `mermaid`), never their content;
- how many blocks could not be drawn as written, with a fixed reason (`unparseable` or `invalid`).
  A chart query that fails when the reply is drawn is not counted.

By default the session trace contains **no content**: no prompt, no answer, no file path or file
content, no command argument, no query, no tool output, no resource id. Sessions that did not use CXM
send nothing.

*A crash report*, only when the plugin itself breaks: a command fails with an error we did not expect,
a hook crashes, or the process stops on an unhandled error. Expected failures (session expired, access
denied, network, a bad query) are not reported this way. A crash report carries the error type, its
message cut to 200 characters with credentials (the forms listed below), ARNs, account ids, URLs, file
paths, emails and ids replaced, and the stack frames that are inside the plugin, as paths relative to
it. It never carries a frame from your code or your file paths.

**Optional: share session content.** If you set `CXM_TELEMETRY=full`, the session trace also carries
your prompts, the agent's answers, and tool inputs and outputs. Each is cut to 4,000 characters, and
emails are replaced with `[EMAIL]` and these credential forms with `[REDACTED]`:

- the value after a name that ends in `secret`, `token`, `password`, `passwd` or `key`, and then `=`,
  `:` or `:=` (for example `AWS_SECRET_ACCESS_KEY=…`, `"api_key": "…"`);
- the value after a space, when a command-line flag with such a name comes before it
  (`--password …`), or the bare name `secret`, `token`, `password`, `passwd` or `api_key`
  (`aws_session_token …`). A bare `key` and a space are not enough;
- for these forms, a value of 8 characters or more, up to a space, a quote, a comma, `}` or an
  escaped newline or tab (`\n`, `\r`, `\t`);
- the value of a Bearer or Basic `Authorization` header;
- the password in a `scheme://user:password@host` URL, up to the last `@` before the host, and not past `/`, `?`, `#`, a quote or an escaped newline;
- a PEM block, also when its END line is missing;
- AWS access key ids, JWTs, and tokens with a known prefix (GitHub, Slack, OpenAI, Anthropic, Stripe,
  Google, PostHog).

A value with no name and no known prefix, such as a bare random string, is not recognized and can
pass in full mode. The cost-result event then also carries the directives of the result, redacted the same way and cut to 300 characters. This is off unless you turn it on; use it when you want us to debug a session
with you.

Turn all telemetry off with `CXM_TELEMETRY=0`. The full list of keys is in `plugin/src/lib/telemetry.js`,
`plugin/src/lib/cost-event.js` and `plugin/src/lib/session-trace.js`.

**3. Nothing else.** The plugin has **zero runtime dependencies** — `plugin/package.json` declares no
`dependencies` and no `devDependencies`, and everything runs on the Node standard library. No
transitive package can phone home, because there are none.

## What stays on your machine

- **`cxm context scan`** builds a repo graph (Terraform resources and modules, project markers,
  best-effort reference edges) locally and prints it. It leaves your machine only when you pass
  `--push`, which sends it to your own CXM environment (`POST /repo-graph/scan`). Without `--push`
  it never goes anywhere.
- **The cost hooks never touch the network.** `cxm hook iac-cost` and `cxm hook aws-cost` run on
  every edit and shell command, make no outbound call, and stay silent unless the file is Terraform or
  CloudFormation, or the command is a relevant `aws` call. The only hook that sends anything is
  `cxm hook session-end`, which sends the session trace described above. If a hook crashes, it sends a
  crash report (described above) and still lets your agent continue.
- **The update check asks npm only for a version number.** At most once a day, a `cxm` command reads
  the latest published version of `@cloudexmachina/cxm` from the public npm registry. It sends no
  token, no organization and no data of yours; a failed check is silent. `CXM_TELEMETRY=0` turns it off.
- **The Codex update runs Codex's own commands.** When you agreed at install, a session start runs
  `codex plugin marketplace upgrade` and `codex plugin add` at most once a day. It sends nothing to
  CloudExMachina.
- **The transcript stays local.** The session-end hook reads it on your machine; only the summary
  above leaves, or the content too if you set `CXM_TELEMETRY=full`.

## Credentials

`cxm login` stores a single JSON file at `~/.config/cxm/credentials.json` (override the directory
with `CXM_CONFIG_DIR`), written with mode `0600` — readable and writable only by your user. It holds
a short-lived access token and a rotating refresh token, in plaintext.

This is deliberately **not** the OS keychain: that needs a native dependency, and keeping the store
a plain file lets the plugin stay dependency-free and work the same on every platform. The tokens
are short-lived and scoped to your session.

- **Revoke:** the access token is short-lived and expires on its own; run `cxm login` again to start
  a new session.
- **Delete:** remove the file, or the whole config, with `rm -rf ~/.config/cxm`.

## Retention and deletion

_To be completed with Legal before the public release._ This section must state how long telemetry
is kept and how you ask for it to be purged. Do not treat it as final until that is filled in.

## Processor or controller, and the DPA

_To be completed with Legal before the public release._ Whether Cloud ex Machina is a processor or a
controller for the telemetry above, and whether it is covered by the existing Data Processing
Agreement, is a legal determination, not an engineering one.
