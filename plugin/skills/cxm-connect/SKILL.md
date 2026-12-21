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
Its shape is below. Any field can be missing. When the file is missing, continue: the list in step 4 starts with GitHub.

```json
{"cloud":"aws","scope":{"kind":"account|organization","id":"..."},"iac":{"tool":"terraform|cloudformation|none","folder":"./infra"},"cost_export":{"mode":"existing|create","location":"s3://..."},"sources":["github","gitlab"]}
```

Ask no question in this step.

## 3. Skip what is already connected

Run `cxm api GET /datasources/`. It lists the cloud connections of the organization, with their provider and status.
Run `cxm api GET /integrations/active_providers`. It lists the Git hosts and tools that are already connected.
Remove from the pick list each source that is already connected and healthy, except GitHub: it stays on line 1 as "connected". Say in one line what you skipped.
A connection that exists but fails its check stays on the list, marked "repair".

## 4. Show the pick list and ask for "yes"

Show the list in this order, with these marks:

```
What to connect?
  [x] 1. GitHub   Free, recommended   → opens the GitHub connection in the browser
  [ ] 2. AWS      ◆ Premium           → "Terraform in <IaC folder>/cxm" for terraform with a known folder; "Terraform in a new folder, or the web page" for none; "CloudFormation: not available yet, Terraform or the web page (asked after you pick it)" for cloudformation; otherwise "your infrastructure code (asked after you pick it)"
  [ ] 3. <each source the user named, then each other source of the discovery result, that `cxm connect open` accepts, except GitHub>   ◆ Premium   → a page in the browser
  More, each ◆ Premium: GitLab, Jira, Linear, Notion, ServiceNow, Slack, Microsoft Teams.
  Premium — included during the beta.
Connect the ticked sources? (yes, the numbers to connect, or no)
```

- GitHub is always line 1, ticked, Free and recommended, also when there is no discovery result. When GitHub is connected and healthy, show it on line 1 as "connected", not ticked.
- The clouds and the other sources come after GitHub, never before. Each one is ◆ Premium and not ticked, unless the user named it in the request or the command argument: tick it too.
- A discovery source that `cxm connect open` does not accept (it accepts only `gitlab`, `jira`, `linear`, `notion`, `servicenow`, `slack` and `teams`, besides GitHub) shows as ◆ Premium, "ask the CloudExMachina team", like another cloud. If the user picks it, tell the user to request it from the CloudExMachina team.
- Another cloud (Azure, Google Cloud) is not available here yet. When the user or the discovery result names one, show it after AWS as ◆ Premium, "ask the CloudExMachina team". If the user picks one, tell the user to request it from the CloudExMachina team.
- Leave out of the More line each source already in the list, and each source that step 3 found connected and healthy.
- When no line is ticked, ask "Which numbers to connect? (the numbers, or no)" instead of offering yes.
- Never show a price and never ask for a payment.

Answers:
- "yes": connect the ticked sources. If no line is ticked, "yes" connects nothing: ask for the numbers.
- Numbers, for example "1 2": connect only those sources. A name from the "More" line adds that source.
- Any other answer: change nothing, and stop.

## 5. Connect

Connect only the sources that the user kept in step 4, GitHub first.

- **GitHub:** run `cxm connect open github`. It opens the GitHub connection of the organization in the browser and prints the URL. Give the URL to the user.
  After the user installs the GitHub App, the page shows the live check of the connection.
- **AWS:** ask only for the fields that step 2 did not give and that no file or command can give, one short question each:
  scope (one AWS account, or an AWS Organization from its management account), IaC tool and folder (Terraform, CloudFormation or none),
  and cost export (an existing hourly cost export with resource IDs, or create one).
  Then follow the `cxm-connect-aws` skill. It writes the code, shows the plan and the permissions, and applies only after a second "yes".
- **Another Git host or a tool:** run `cxm connect open <source>`, with `gitlab`, `jira`, `linear`, `notion`, `servicenow`, `slack` or `teams`.
  It opens the connection page in the browser and prints the URL. Give the URL to the user. The page runs the check and shows its result.

## 6. Register and report

For AWS, the `cxm-connect-aws` skill registers the connection with `cxm connect register` and reports its check.
At the end, give one line per source: connected, waiting for the page in the browser, or failed with the action that fixes it.
