---
name: cxm-cost-drivers
description: Use when the user asks about their cloud costs, cloud bill, top spend, biggest cost drivers, or where their cloud money goes, or asks to chart, graph or plot their spend or its trend. Use it before raw `aws ce` calls, `bq` queries on the Google Cloud billing export, or `gcloud billing` calls. Queries the top spend-by-service for their connected CloudExMachina organization.
---

# Cloud cost drivers (CloudExMachina)

**Read `../cxm-shared-rules.md` first** (the path is relative to this skill's base directory).
It holds how to query CXM and how to answer, for every CXM skill. Follow it in every answer.

**Picture:** when the answer lists 3 or more services, a bar chart of spend by service, with its table.

## Route first — what grain does the question need?

The cube below is grained by **service / account / region**. Pick the path before you query:

- **Top spend / where the money goes / biggest drivers** → the service-level cube below.
- **Finer than service** — a **usage type** (data transfer, NAT, egress, cross-AZ), an **API
  operation** (S3 GET vs PUT vs LIST requests), a **per-resource** split (by bucket / instance / resource), a specific **account**, or a
  **spike** ("what drove it", "why did X jump") → the service-level cube can't resolve these, but
  **CloudExMachina's line-item cost cube `costs` can** — it carries `usage_type`, `operation`,
  `asset_id`, `account_id`, `product_service_name`, and `billing_day`. Query THAT via `cxm analytics query`
  (unsure of the exact measure/dimension names? `cxm analytics schema costs` lists them in one
  call — don't guess or grep). Only if the cube genuinely can't
  reach it, fall back to `aws ce get-cost-and-usage --group-by USAGE_TYPE` or a query on the Cost and Usage Report (CUR).
  For Google Cloud Platform, the fallback is the `bq query` of **Google Cloud Platform fallback** below.
  **Never conclude "CXM is service-level only, can't answer" and hand the query back** — that is the
  one failure this skill exists to prevent. See **When service-level isn't the grain** below.

When the user asks for top cloud spend, run the analytics query below through the authenticated
passthrough. Fill `TODAY` with today's date and `FROM` with the date 90 days earlier (both
`YYYY-MM-DD`):

```bash
cxm analytics query '{
  "measures": ["spend_by_service.sum_current_unblended_cost"],
  "dimensions": ["spend_by_service.cloud_provider_id", "spend_by_service.product_service_name"],
  "timeDimensions": [{"dimension": "spend_by_service.billing_day", "dateRange": ["FROM", "TODAY"]}],
  "order": {"spend_by_service.sum_current_unblended_cost": "desc"},
  "limit": 10
}'
```

**Comparing this month vs last** ("how did each service move"): the current month is partial, so never
compare a partial MTD against a full prior month — that fakes a drop. Compare **like-for-like** (same
day-of-month range, e.g. Sep 1–9 vs Aug 1–9) for the delta, AND give the **projected month-end run-rate**
(`MTD ÷ elapsed_days × days_in_month`) so the trend is actionable, not just descriptive. Lead each
service with its delta and % move. If the ask is "show me" a breakdown, a chart-shaped answer beats a
bare table.

The command returns `{ organization, rows }`, one row per provider and service with its unblended cost.
Credits cut the cost of a Google Cloud Platform service to about 0, so the top 10 rows can omit it.
After the query, list the providers. Query `spend_by_service.cloud_provider_id` as the only dimension, with no limit.
When the list holds more than one provider, run the query above once for each provider except `gcp`.
Use a `spend_by_service.cloud_provider_id` equals filter. Show one ranked list for each provider.
When `gcp` is in the list, show the list of **Google Cloud Platform: cost before credits** as its ranked list.
Show the credits total on its own line.
Present a short ranked list with amounts and their currency, note the 90-day window, and attribute the
data to **CloudExMachina**.

## Google Cloud Platform: cost before credits

Credits cut the cost of a Google Cloud Platform month to about 0.
For example, an invoice month can show -0.02 USD for 20,881.86 USD of usage.
So `spend_by_service.sum_current_unblended_cost` hides the usage of a Google Cloud Platform organization.
For the cost **before credits**, query `costs` with `costs.cloud_provider_id` equal to `gcp`
and `costs.line_item_type` not equal to `Credit`.
Show the credits on their own line. Run the same query with `line_item_type` equal to `Credit`.
Use `costs.billing_currency` as the only dimension. This gives one total for each currency.
Add `costs.billing_currency` as a dimension to the query of the cost before credits.
Each row keeps its own currency. A dataset can hold billing accounts in different currencies.
Run the query below once with `costs.billing_currency` as the only dimension and no limit.
When it returns more than one `billing_currency`, run the query below once for each currency, with a `costs.billing_currency` equals filter, and show one ranked list for each currency.
Never add amounts of different currencies. Convert no currency.
For the **usage only** (no `Fee`, `Tax` or `Adjustment`), use the segment `costs.usage_charges_only`.

```bash
cxm analytics query '{
  "measures": ["costs.sum_current_unblended_cost"],
  "dimensions": ["costs.billing_currency", "costs.product_service_name"],
  "timeDimensions": [{"dimension": "costs.billing_day", "dateRange": ["FROM", "TODAY"]}],
  "filters": [
    {"member": "costs.cloud_provider_id", "operator": "equals", "values": ["gcp"]},
    {"member": "costs.line_item_type", "operator": "notEquals", "values": ["Credit"]}
  ],
  "order": {"costs.sum_current_unblended_cost": "desc"},
  "limit": 10
}'
```

For Google Cloud Platform rows, `account_id` is the project id.
It is the billing account id for a line billed to no project.
`usage_type` is the SKU description. `operation` is null, so never group by `operation`.
Group these rows by `usage_type` alone.

## When service-level isn't the grain the question needs

The service-level cube (`spend_by_service`) is grained by **service / account / region**.
The line-item cube **`costs`** goes finer — `usage_type`, `operation`, `asset_id`, `account_id`,
`product_service_name`, `billing_day`. Reach for it, don't hand the query back:

- **Usage-type attribution** — "data transfer", "NAT", "egress", "cross-AZ". These
  are usage types billed *inside* services. Group `costs` by `usage_type` (filter to the
  service). Quote the usage types with $ (and volume where the row has it).
- **Operation attribution** — **S3 GET vs PUT vs LIST**, or any "which API call costs". Group `costs`
  by `operation` × `usage_type` (`GetObject`, `PutObject`, `ListBucket`, …). `Requests-Tier1` bills
  PUT, COPY, POST and LIST together, so never call Tier1 "PUT": LIST can be most of it. For request
  cost, keep only the usage types that contain `Requests-` (operator `contains`: outside us-east-1
  they carry a region prefix, such as `EUW1-Requests-Tier1`). Egress rows also carry `GetObject`,
  so report egress on its own line. `operation` scans the raw bill: filter on `product_code`, the accounts and the
  dates, use the `usage_charges_only` segment, and pass `--timeout 300`.
- **Per-resource** ("by bucket", "which instance") — add `asset_id` to the dimensions (drop the rows
  where it's null or empty). This is how you answer "GET vs PUT **by bucket**" — `operation` ×
  `usage_type` × `asset_id`.
- **A spike / "what drove it"** — group `costs` by `billing_day` (× account/service), compare
  the spike window to the prior baseline, name what moved, then drill to `usage_type`. Lead with the
  driver, its $, and the delta vs baseline.
- Only when the cube truly can't reach it: `aws ce get-cost-and-usage --group-by USAGE_TYPE` or a query
  on the Cost and Usage Report (CUR). Defer to a deeper step (VPC Flow Logs for per-ENI talkers) only when even the CUR can't.
- **Google Cloud Platform fallback** — `gcloud billing` has no cost query, so use `bq query` on the billing export.
  The table is `<project>.<dataset>.gcp_billing_export_resource_v1_<billing account id>`.
  When only the standard export exists, the table is `gcp_billing_export_v1_<billing account id>`.
  In the billing account id, replace each `-` with `_`.
  `cost` is before credits. Sum `cost` and the `credits` array.
  Group by `service.description` or `sku.description`. Filter on `invoice.month = 'YYYYMM'`:
  ```bash
  bq query --use_legacy_sql=false 'SELECT service.description AS service_name, SUM(cost) AS cost_before_credits,
    SUM(IFNULL((SELECT SUM(amount) FROM UNNEST(credits)), 0)) AS credits
    FROM `<project>.<dataset>.gcp_billing_export_resource_v1_<billing account id>`
    WHERE invoice.month = "YYYYMM" GROUP BY service_name ORDER BY cost_before_credits DESC'
  ```
  Show the credits on their own line.

Rule: run the query that actually answers what was asked; defer only the genuinely expensive or
side-effectful next step. Never end a cost answer with a query for the user to run themselves.

The first query of the day can take a minute (the data warehouse is warming up) — that is
normal. If the command says "Not logged in" or "Session expired", tell the user to run
`cxm login`.
