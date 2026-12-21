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
| `github_actions_short_job_rounding` | Workflows where rounding accounts for a large share of billed minutes. | The price of all rounding waste in the workflow. Size a specific merge separately. |
| `github_actions_x64_runner` | Workflows with billed Linux x64 minutes that could cost less on Linux ARM. | The billed x64 minutes times the difference between the x64 and ARM rates. Check ARM compatibility and expected runtime. |
| `github_actions_matrix_job_merge` | Compatible matrix jobs that could share setup and run as one job. | The estimated reduction in billed minutes from shared setup and one final round-up, priced after adjustments for overlapping rounding and x64 findings. |

For a specific merge, use measured durations for the jobs on the same runner SKU. Round each duration up to a whole minute and add the results. Subtract the combined duration rounded up once. Include any setup that still runs in the combined job. The combined duration can also cross a minute boundary. Two 20-second jobs bill two minutes separately and one minute together. Two 36-second jobs also bill two minutes separately, but still bill two minutes together. Price only the minutes the merge removes at the applicable SKU rate.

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
