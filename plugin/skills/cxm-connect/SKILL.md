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
{"scope":{"kind":"account|organization","id":"..."},"iac":{"tool":"terraform|cloudformation|none","folder":"./infra"},"cost_export":{"mode":"existing|create","location":"s3://..."}}
```

Ask no question in this step.

## 3. Skip what is already connected

Run `cxm api GET /datasources/`. It lists the cloud connections of the organization, with their provider and status.
Run `cxm api GET /integrations/active_providers`. It lists the Git hosts and tools that are already connected.
Keep what these two commands return for step 4. Ask no question in this step.

## 4. Ask which sources to connect

Open with one welcome line: the organization name, and, when nothing is connected yet, that one connected source gives access to the workspace. Then ask one question.

**With a question tool** (Claude Code: `AskUserQuestion`), ask one multi-select question, "Which sources do you want to connect?", with these options in this order:

1. **GitHub (Recommended)**: "Free tier. CI and workflow costs, and the fixes as pull requests. Opens the GitHub App install in your browser."
   When step 3 found GitHub connected and healthy, keep it first with the label "GitHub ✓ connected" and the description "Already connected." If the user picks it, change nothing for GitHub.
2. **AWS**: "Premium. Your cloud bill and its savings. I write the Terraform module with you and apply it only after your yes."
3. **Another cost source**: "Premium. Azure, Google Cloud, Kubernetes, Datadog or PostHog. The CloudExMachina team sets it up with you."
4. **Tools for fixes and reports**: "GitLab, Jira, Linear, Notion, ServiceNow, Slack or Microsoft Teams. No cost data; they receive the fixes and the reports."

Except for GitHub and AWS, remove from the option text each source that step 3 found connected and healthy, and leave out an option with no source left. When AWS is connected and healthy, keep it as "AWS ✓ connected", so the user can add another account. Write "repair" after the name of a source that fails its check. Pre-select nothing. The user can also type an answer in "Other".

**Without a question tool**, show the same four options as a short numbered list, one line each with its description, and ask "Which do you want to connect? Say the names or the numbers."

Rules:
- The clouds and the other sources come after GitHub, never before.
- When the user named a source in the request or the command argument, say so in the welcome line, and put that option first after GitHub.
- Never show a price, never ask for a payment, and never mention the beta.
- Ask only this question in this step. Ask the AWS scope, code and cost export in step 5, after the user picks AWS.
- Name only an account ID, an organization ID or a bucket that the user gave or that `.cxm/connect-plan.json` holds. Never print an ID that another command found. Never guess the CloudExMachina accounts.

Answers:
- **GitHub** or **AWS**: connect it in step 5. The pick is the "yes" to open the GitHub page, or to write the AWS module and run `terraform plan`, which reads the AWS account. Say so before you start.
- **Another cost source**: ask which one in a second question as plain text that lists only the names the option still holds (a question tool holds four options at most), then tell the user to request it from the CloudExMachina team, who sets it up.
- **Tools for fixes and reports**: ask which tools in a second question as plain text that lists only the names the option still holds, then run `cxm connect open <source>` for each one in step 5.
- A name typed in "Other": treat it as a pick of that source. For a source that no option names, tell the user to request it from the CloudExMachina team.
- Nothing picked, "no", or an unclear answer: change nothing, and stop.

## 5. Connect

Connect only the sources that the user kept in step 4, GitHub first.

- **GitHub:** run `cxm connect open github`. It opens the GitHub connection of the organization in the browser and prints the URL. Give the URL to the user.
  After the user installs the GitHub App, the page shows the live check of the connection.
- **AWS:** ask one short question for each field that is still unknown. A field is unknown when step 2 did not give it and the user did not give it. Never fill the scope from a command.
  The fields are scope, IaC tool and folder, and cost export.
  Scope is one AWS account, or an AWS Organization from its management account.
  Ask for the account ID of the scope when you do not know it yet. When step 3 lists a connected and healthy datasource of the same scope kind for that account, tell the user that it is already connected, and stop for AWS. A lone management account does not block its whole Organization.
  When step 3 lists a connected and healthy AWS Organization and the account is not its management account, ask whether the account belongs to that Organization, without printing the Organization ID. On yes, tell the user that the Organization already covers it, and stop for AWS.
  When the matching datasource fails its check, continue: the steps below repair it.
  The IaC tool is Terraform, CloudFormation or none. Ask for its folder too.
  The cost export is an existing hourly cost export with resource IDs, or one to create.
  Then follow the `cxm-connect-aws` skill. It writes the code, shows the plan and the permissions, and applies only after a second "yes".
- **Another Git host or a tool:** run `cxm connect open <source>`, with `gitlab`, `jira`, `linear`, `notion`, `servicenow`, `slack` or `teams`.
  It opens the connection page in the browser and prints the URL. Give the URL to the user. The page runs the check and shows its result.

## 6. Register and report

For AWS, the `cxm-connect-aws` skill registers the connection with `cxm connect register` and reports its check.
At the end, give one line per source: connected, waiting for the page in the browser, or failed with the action that fixes it.
