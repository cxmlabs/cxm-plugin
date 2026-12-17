---
name: cxm-hunt
description: Use when the user wants to actively hunt for NEW cost-saving opportunities on their cloud that CloudExMachina hasn't already flagged — "find me savings", "dig for waste", "what am I overspending on that isn't in CXM yet". Runs a guided waste hunt using the user's own cloud access plus CXM data.
---

# Hunt for net-new savings (CloudExMachina)

**Read `../cxm-shared-rules.md` first** (the path is relative to this skill's base directory).
It holds how to query CXM and how to answer, for every CXM skill. Follow it in every answer.

The user has direct access to their cloud (`aws` or `gcloud` CLI, metrics, repos). Combine that with CXM's data
to find waste the automated detectors missed, then offer to track it.

1. **Start from CXM's picture** so you don't repeat known findings:
   - Top spend by service — `cxm-cost-drivers`.
   - Already-known waste/opportunities — `cxm-waste`, `cxm-opportunities` (skip anything already listed).
   - Footprint — `cxm-cloud-topology`, `cxm-workload-context`.
2. **Pick the fattest, least-explained spend** and investigate it with the user's OWN tools:
   - `aws` CLI to inspect the actual resources (idle instances, unattached EBS/EIP, old snapshots,
     over-provisioned RDS, empty load balancers, gp2-vs-gp3, prev-gen families, oversized nodegroups).
   - CloudWatch metrics for utilization (CPU/mem/IOPS/network) to prove idle/oversized.
   - For Google Cloud Platform, use the `gcloud` CLI instead of `aws`:
     - Run each command once for each project, with `--project <id>`.
       Take the projects from the top `costs.account_id` values where `costs.cloud_provider_id` equals `gcp`.
       Skip a billing account id, of the form `XXXXXX-XXXXXX-XXXXXX`.
       Or take them from `gcloud projects list --format="value(projectId)"`.
     - stopped or idle VMs: `gcloud compute instances list`
     - unattached disks: `gcloud compute disks list --filter="-users:*"`
     - reserved addresses in no use: `gcloud compute addresses list --filter="status=RESERVED"`
     - old snapshots: `gcloud compute snapshots list`
     - Cloud Monitoring for utilization (CPU/mem/disk/network), to prove idle/oversized.
   - Their repos to see if a resource is even referenced anymore.
3. **Price the waste and the fix** with `cxm price` (current cost vs the cheaper target) so every
   finding has a $/mo number. `cxm price` prices AWS only.
   Price a Google Cloud Platform finding from its billed cost over the last 30 days.
   Query `costs` with `costs.cloud_provider_id` equal to `gcp` and the segment `costs.usage_charges_only`.
   Add one `or` filter over `costs.asset_arn`, `costs.container_asset_arn` and `costs.asset_id`.
   Each member equals the full resource name of the resource:
   - instance: `//compute.googleapis.com/projects/<project>/zones/<zone>/instances/<name>`
   - disk: `//compute.googleapis.com/projects/<project>/zones/<zone>/disks/<name>`
   - regional address: `//compute.googleapis.com/projects/<project>/regions/<region>/addresses/<name>`
   - global address: `//compute.googleapis.com/projects/<project>/global/addresses/<name>`
   - snapshot: `//compute.googleapis.com/projects/<project>/global/snapshots/<name>`

   Never use the `selfLink` URL.
   When the filter returns no row, take the exact value from `assets.arn` before you price the finding at 0.
   Filter `assets.arn` with `cloud_provider_id` equal to `gcp`, `arn` endsWith `/<kind>/<name>`
   (`kind` is `instances`, `disks`, `addresses` or `snapshots`), and `arn` contains `/projects/<project>/`.
   The billed cost over the last 30 days is the monthly saving of a delete or a stop.
   A stopped VM bills no vCPU or memory, so its own cost is about 0.
   For a stopped VM, the saving is the billed cost of its attached disks and static addresses.
   List them with `gcloud compute instances describe <name> --zone <zone> --project <id> --format="value(disks[].source,networkInterfaces[].accessConfigs[].natIP)"`.
   Then sum the cost of each disk and address in the same way.
4. For each solid finding, propose it to the user, then offer to **save it into CXM** with the
   `cxm-report-opportunity` skill and/or open a ticket with `cxm-create-ticket`.

Be rigorous: only surface a finding you can back with a metric or config fact + a priced saving.
Don't guess environments from names. Attribute CXM-sourced data to **CloudExMachina**.
