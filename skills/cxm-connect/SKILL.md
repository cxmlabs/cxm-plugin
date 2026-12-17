---
name: cxm-connect
description: Use when the user wants to connect a cloud account, an AWS Organization, a Git host or a tool to CloudExMachina, the first time or later — "connect my cloud", "connect AWS", "add an account", "connect GitHub", "/connect", or when they have no data connected yet.
---

# Connect a cloud or a tool to CloudExMachina

**Read `../cxm-shared-rules.md` first** (the path is relative to this skill's base directory).
It holds how to query CXM and how to answer, for every CXM skill. Follow it in every answer.

This is the one entry point to connect a source, for the first connection and for each new one.
Do the steps in order. Never apply, send or open anything before the user says "yes".

## 1. Check the session

Run `cxm whoami`. If it says "Not logged in" or "Session expired", tell the user to run `cxm login`, then stop.
Otherwise say in one line who is signed in and for which organization.

## 2. Find the setup

If the repository has `.cxm/connect-plan.json` (the result of the discovery step, when available), read it.
Its shape is below. Any field can be missing.

```json
{"cloud":"aws","scope":{"kind":"account|organization","id":"..."},"iac":{"tool":"terraform|cloudformation|none","folder":"./infra"},"cost_export":{"mode":"existing|create","location":"s3://..."},"sources":["github","gitlab"]}
```

Ask only for the fields that are missing, one short question each:

- **Cloud.** AWS is available now. For another cloud, say it is not available yet, and tell the user to request it from the CloudExMachina team. Then stop for that cloud.
- **Scope.** One AWS account, or an AWS Organization (connect from its management account).
- **IaC tool and folder.** Terraform, CloudFormation or none, and the folder of that code.
- **Cost export.** An existing hourly cost export with resource IDs (its bucket), or create one.

Do not ask for a value that a file or a command can give you.

## 3. Skip what is already connected

Run `cxm api GET /datasources/`. It lists the cloud connections of the organization, with their provider and status.
Run `cxm api GET /integrations/active_providers`. It lists the Git hosts and tools that are already connected.
Remove from the plan each source that is already connected and healthy. Say in one line what you skipped.
A connection that exists but fails its check stays in the plan as "repair".

## 4. Show the plan and ask for "yes"

Show a numbered list: each source to connect, and how (Terraform in a folder, or a browser page).
Ask: "Connect these? (yes, the numbers to keep, or no)".
- "yes": keep all the sources.
- Numbers, for example "1 3": keep only those sources.
- Any other answer: change nothing, and stop.

## 5. Connect

Connect only the sources that the user kept in step 4.

- **AWS:** follow the `cxm-connect-aws` skill. It writes the code, shows the plan and the permissions, and applies only after a second "yes".
- **A Git host or a tool:** run `cxm connect open <source>`, with `github`, `gitlab`, `jira`, `linear`, `notion`, `servicenow`, `slack` or `teams`.
  It opens the connection page in the browser and prints the URL. Give the URL to the user. The page runs the check and shows its result.

## 6. Register and report

For AWS, the `cxm-connect-aws` skill registers the connection with `cxm connect register` and reports its check.
At the end, give one line per source: connected, waiting for the page in the browser, or failed with the action that fixes it.
