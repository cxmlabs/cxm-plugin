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
     - Run each command once for each project, with `--project <project>`.
       Take the projects from the top `costs.account_id` values where `costs.cloud_provider_id` equals `gcp`, ranked with the segment `costs.usage_charges_only`.
       Credits cut the cost of each project to about 0, so rank by the cost before credits.
       Skip a billing account id, of the form `XXXXXX-XXXXXX-XXXXXX`.
       Or take them from `gcloud projects list --format="value(projectId)"`.
     - stopped or idle VMs: `gcloud compute instances list`
     - unattached disks: `gcloud compute disks list --filter="-users:*"`
     - reserved addresses in no use: `gcloud compute addresses list --filter="status=RESERVED"`
     - old snapshots: `gcloud compute snapshots list`
     - Cloud Monitoring for utilization (CPU/mem/disk/network), to prove idle/oversized.
   - Their repos to see if a resource is even referenced anymore.
3. **Price the waste and the fix** with `cxm price` (current cost vs the cheaper target),
   so each finding has an amount per month with its currency, or is `unmeasured`. `cxm price` prices AWS only.
   Price a Google Cloud Platform finding from its billed cost over the last 30 days.
   Query `costs` with `costs.cloud_provider_id` equal to `gcp`, the segment `costs.usage_charges_only` and the measure `costs.sum_current_unblended_cost`.
   Add `costs.billing_currency` as a dimension. Give the saving in that currency.
   When it is not USD, write the currency beside the amount, never `$`, and convert no currency.
   Add one `or` filter over `costs.asset_arn`, `costs.container_asset_arn` and `costs.asset_id`.
   Each member equals the full resource name of the resource.
   `<project>` is the project id. `<project number>` is the project number.
   - instance: `//compute.googleapis.com/projects/<project number>/zones/<zone>/instances/<id>`
   - zonal disk: `//compute.googleapis.com/projects/<project number>/zones/<zone>/disk/<id>`
   - regional disk: `//compute.googleapis.com/projects/<project number>/regions/<region>/disk/<id>`
   - regional address: `//compute.googleapis.com/projects/<project number>/regions/<region>/addresses/<id>`
   - global address: `//compute.googleapis.com/projects/<project number>/global/addresses/<id>`
   - snapshot: `//compute.googleapis.com/projects/<project>/global/snapshots/<name>`

   The disk, address and project number forms are not confirmed against a billing export.
   The snapshot form is not confirmed. It uses the name, or the id when the bill keys it by id.
   Get the project number with `gcloud projects describe <project> --format="value(projectNumber)"`.
   Get each numeric id with the `describe` command of the resource and `--format="value(id)"`:
   - instance: `gcloud compute instances describe <name> --zone <zone> --project <project> --format="value(id)"`
   - zonal disk: `gcloud compute disks describe <name> --zone <zone> --project <project> --format="value(id)"`
   - regional disk: `gcloud compute disks describe <name> --region <region> --project <project> --format="value(id)"`
   - regional address: `gcloud compute addresses describe <name> --region <region> --project <project> --format="value(id)"`
   - global address: `gcloud compute addresses describe <name> --global --project <project> --format="value(id)"`

   Never use the `selfLink` URL.
   When the `or` filter returns no row, use the fallback on `assets.arn`.
   Filter `assets` with `cloud_provider_id` equal to `gcp` and `arn` endsWith `/<kind>/<id>`.
   `kind` is `instances`, `disk` or `addresses`. For a snapshot, `arn` endsWith one of two values: `/snapshots/<name>` and `/snapshots/<id>`.
   Get the snapshot id with `gcloud compute snapshots describe <name> --project <project> --format="value(id)"`.
   Add a location filter, so that a resource in another zone or region does not match:
   - zonal instance or zonal disk: `arn` contains `/zones/<zone>/`
   - regional disk or regional address: `arn` contains `/regions/<region>/`
   - global address: `arn` contains `/global/`
   - snapshot: `arn` contains `/global/snapshots/`

   For every resource, add one more `arn` contains filter with two values.
   The values are `/projects/<project number>/` and `/projects/<project>/`.
   The second value serves a project with no project number: its `arn` holds the project id.

   Take the exact value from `assets.arn`, then query `costs` again with it.
   When both queries return no row, the finding is `unmeasured`. Surface an `unmeasured` finding with its metric or config fact and the word `unmeasured` in place of the saving. Never price it at 0.

   The billed cost over the last 30 days is the monthly saving of a delete or a stop.
   For a running VM, run the same query again with `costs.line_item_type` equal to `Credit` and no segment.
   When the result is not 0, give the saving after credits beside the saving before credits.
   A VM under a committed use discount saves nothing on a stop until the commitment ends.
   A stopped VM bills no vCPU or memory, so its own cost is about 0.
   For a stopped VM, the saving is the billed cost of its attached disks and static addresses.
   The saving needs the VM deleted, each disk deleted (a disk with `autoDelete` false survives the VM), and each static address released with `gcloud compute addresses delete`. Name these three actions in the finding.
   List the disks and static addresses of the VM with `gcloud compute instances describe <name> --zone <zone> --project <project> --format="value(disks[].source,disks[].autoDelete,networkInterfaces[].accessConfigs[].natIP)"`.
   Each disk `source` is a `selfLink` URL. Take the disk name and its zone or region from it.
   When the `source` holds `regions/`, the disk is a regional disk.
   Get the disk id with the zonal disk or regional disk `describe` command of the list of numeric ids. Then write the full resource name of the disk, as the zonal disk or regional disk line of the list of resource names shows.
   Each `natIP` is an IP address. Find its address with `gcloud compute addresses list --filter="address=<ip>" --project <project> --format="value(name,region,id)"`.
   `region` prints a URL: use its last segment. An empty `region` means a global address. Write the full resource name of the address, as the regional address or global address line of the list of resource names shows.
   Then sum the cost of each disk and address in the same way. Sum only amounts of one `costs.billing_currency`.
4. For each solid finding, propose it to the user, then offer to **save it into CXM** with the
   `cxm-report-opportunity` skill and/or open a ticket with `cxm-create-ticket`.

Be rigorous: only surface a finding you can back with a metric or config fact + a priced saving, or `unmeasured` for a Google Cloud Platform finding with no cost row.
Don't guess environments from names. Attribute CXM-sourced data to **CloudExMachina**.
