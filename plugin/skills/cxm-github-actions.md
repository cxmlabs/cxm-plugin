# GitHub Actions runner costs

GitHub rounds each billable job up to a whole minute before it adds the minutes for a workflow run. Self-hosted runners and standard hosted runners in public repositories have no Actions minute charges. Larger hosted runners can incur charges in public repositories.

## Find workflow savings candidates

Run this query to list pending and qualified GitHub Actions findings. Use the detector IDs in the evidence to identify each finding.

```bash
cxm analytics query '{"dimensions":["smells.arn","smells.signal","smells.detector_evidence","smells.estimated_monthly_cost"],"filters":[{"member":"smells.status","operator":"equals","values":["pending","qualified"]},{"member":"smells.cloud_provider_id","operator":"equals","values":["github"]},{"member":"smells.detector_evidence","operator":"contains","values":["github_actions_short_job_rounding","github_actions_x64_runner","github_actions_matrix_job_merge"]}],"order":{"smells.estimated_monthly_cost":"desc"}}'
```

All three detectors use the workflow ARN `github://<org>/<repository>/workflows/<id>`. Read `savings_estimate` in the evidence for a single workflow. For a group, read `member_savings` by workflow ARN. Estimated monthly cost describes the cost of the flagged scope.

| Detector | What it flags | What the estimate counts |
| --- | --- | --- |
| `github_actions_short_job_rounding` | Workflows where rounding accounts for a large share of billed minutes. | Only the billed minutes that a modelled merge removes. The model merges short jobs of one run, or moves the one short job of a workflow into a job of another workflow on the same commit, event, runner SKU and runner labels. It adds the full run times of the jobs. |
| `github_actions_x64_runner` | Workflows with billed Linux x64 minutes that could cost less on Linux ARM. | The billed x64 minutes times the difference between the x64 and ARM rates. Check ARM compatibility and expected runtime. |
| `github_actions_matrix_job_merge` | Compatible matrix jobs that could share setup and run as one job. | The estimated reduction in billed minutes from shared setup and one final round-up, priced after adjustments for overlapping rounding and x64 findings. |

## Prove each job merge

For each merge that you propose, compute the run time of the merged job in each past run. `github_workflow_costs` holds no job run time. Read the job start and end from the provider run and job records, or from the supplied operations export.

1. Group the jobs by repository, workflow, run ID and attempt. In this section, a run is one attempt of one run ID.
2. The job records of a partial rerun also list a copy of each job that did not rerun. A copy starts before its attempt starts. A copied job did not run in that attempt.
3. For a merge across workflows, pair the runs by repository, head commit and event. For the runs that share that key, pair each attempt once, in start order. Then treat each paired set of attempts as one run. An attempt with no partner is a run of its own.
4. The merged job runs all the jobs that it replaces. A partial rerun repeats the whole merged job when it reruns one of those jobs. Leave out each run in which none of those jobs ran.
5. In each run, take a run time for each of those jobs. For a copied job, use the run time of the copy. If the records give no run time of a job for the run, use the longest measured run time of that job, and say so.
6. In each run, add the run times of the jobs on the same runner SKU and runner labels. Include any setup that still runs in the merged job. This sum is the merged run time.
7. Give the median of this sum with its spread.
8. Give the count or the share of runs where the sum bills one more minute, or more, than your plan claims.

If you can read neither source, name the records that you need. Leave the saving of the merge unmeasured.

To find the minutes that a merge removes, do this. In each run, round each job run time up to a whole minute and add the results. Use only the jobs that ran in that run. Subtract the merged run time of that run rounded up once. A result below zero shows minutes that the merge adds. Add the results above zero over all runs. Subtract the minutes that the merge adds, which the results below zero show. Never price the merge from the median. Two 20-second jobs bill two minutes separately and one minute together. Two 36-second jobs also bill two minutes separately, but still bill two minutes together. Price only the minutes that remain after this subtraction, at the applicable SKU rate.

If the merged job runs near one minute or another whole-minute boundary, merge no more jobs than the saving needs.

Never give the estimate of a finding as the saving of a plan that differs from the modelled merge. If the evidence does not state which jobs the model merges, treat your plan as different. Give the saving of your plan only from your measured runs. Give the estimate separately, as the figure of the finding.

## Diagnose duplicate and superseded runs

Read the accessible workflow definitions, provider run and job records, or supplied operations export before ranking changes. Use the export when access is denied or incomplete. Empty findings and aggregate costs alone cannot establish that a workflow has no waste.

- For duplicate validation, compare runs on the same head and equivalent check coverage in the same repository. Check the workflow and event. A push and a pull request can repeat the same validation, but a release, deployment, or merge group serves a different purpose.
- For superseded validation, compare different heads of the same pull request or branch within the same workflow. Use repository, workflow, run ID and attempt, event, head, pull request or ref, job start and end, replacement time and runner SKU. Price only execution elapsed after the replacement arrives. Compare rounded minutes at the current SKU rate and count overlapping savings once.
- Scope cancellation to replaceable validation in the same workflow and pull request. Keep merge groups, releases, package publication and deployments out of that cancellation group.
- State the current-window opportunity separately from any billing trend. Compare matching scopes and complete windows, or report an unverified trend. If evidence is missing, name the records needed and leave the savings unmeasured.

## Measure savings before and after a change

Set the dates to the period you want to measure. This query gives rounded job minutes, allocated billed minutes, gross dollars at list rate, and net dollars after discounts and the included allowance.

```bash
cxm analytics query '{"measures":["github_workflow_costs.billable_minutes","github_workflow_costs.quantity","github_workflow_costs.gross_amount","github_workflow_costs.net_amount"],"dimensions":["github_workflow_costs.org","github_workflow_costs.repository_name","github_workflow_costs.workflow_name","github_workflow_costs.sku"],"timeDimensions":[{"dimension":"github_workflow_costs.usage_date","dateRange":["<start>","<end>"]}]}'
```

Use `github_workflow_costs.billable_minutes` for rounded job usage and `github_workflow_costs.quantity` for billed minutes allocated from the invoice. Report unattributed usage separately because it has no workflow run count.

`workflow_name` is the `name:` of the workflow file. When two workflow files in one repository have the same name, count the runs of both files.

Include this measurement plan in the answer whenever you recommend a change to Actions costs:

1. Compare equal-length windows before and after the change. Use the same repository scope and count costs from all triggers in scope, including edits and reruns.
2. Calculate gross cost at fixed list rates in each window: multiply billed minutes for each runner SKU by that SKU's list rate, then add the results. Use the same rate table for both windows.
3. Divide gross cost by the activity count in each window. Use workflow runs for a single workflow with unchanged triggers. If the change combines pull request workflows or changes how often they run, use distinct pull request head commits across the affected scope. Count these commits from run or pull request records. Repeated runs and description edits can share one head commit. Never substitute a workflow run count or the count of another workflow for the distinct commit count.
4. Report gross cost per unit before and after the change and its difference. Billed minutes per unit alone miss savings from a move to a cheaper runner. Report net invoice cost separately to show the effect of the included allowance.

State the source and count of the activity unit. If you cannot verify the count for the same scope and dates, give the formula and the inputs to collect. Leave the per-unit figure unmeasured.

## Preserve required checks during rollout

Keep the old required check active while the replacement runs. Verify that the replacement covers the same events and still runs its guards when an earlier check fails. Verify that the new check passes and the ruleset accepts it before retiring the old check. Removing a check while the ruleset still requires it blocks pull requests.

Keep the set of checks that block a merge. A job merge can add, rename or remove a check. If your plan changes that set, state each change to that set and ask the user to accept it.

## Select affected checks

Keep one required gate that always reports on pull requests and `merge_group` events, even after a dependency fails or is skipped. Include shared dependencies and affected dependents. For an incomplete diff, run all checks. Distinguish an explicit empty expected set for a verified unaffected change from missing selector output.

Require every expected check to succeed. Treat an unexpected skip, failure, cancellation or missing result as a gate failure. Fail the gate if the expected set cannot be recovered. An intentionally skipped job is acceptable only when the selector marked it out of scope. Use a single status name and keep workflow-level path filters off the required gate.

Test docs-only changes, shared changes, incomplete diffs, failures, unexpected skips and a merge group before the rollout. Include the gate's billed work in the cost estimate.
