---
name: cxm-commitments
description: Use when the user asks whether to buy, or how much to buy, of Savings Plans or Reserved Instances — "should we buy more commitment", "how much SP should I add", "size an RI purchase", "what commitment should we lock in". Sizes a layered buy list from the commitment ladder and the Reservation fleet, net of what the estate already holds.
---

# Commitment planning — size a Savings Plan or Reservation buy (CloudExMachina)

**Read `../cxm-shared-rules.md` first** (the path is relative to this skill's base directory).
It holds how to query CXM and how to answer, for every CXM skill. Follow it in every answer.

You size a Savings Plan or Reservation buy for the estate. You return a layered buy list. Do the
investigation and judgment below.

For code that compares, sizes or orders commitment offers, go directly to "Check the offers and the
quantity". It reads public AWS sources and needs no login.

## Step 1 — Settle the segment

A commitment question is under-specified in one way that matters: the segment. Term and payment
option are not a scope question. They enter only through the measured discount rate. So the same
ladder answers all of them.

- Default to Compute and say you did. Compute has the broadest eligibility.
- Name the other segments where the org has eligible usage. Offer them.
- Never sum across segments.

## Step 2 — Read the ladder and existing holdings

For a Savings Plan, read the commitment ladder for the segment:

```bash
cxm analytics query '{"measures":["commitment_ladder.mct_hourly_usd","commitment_ladder.redline_hourly_usd","commitment_ladder.covered_ode_hourly_usd","commitment_ladder.discount_rate","commitment_ladder.basis_usable","commitment_ladder.hour_coverage_pct","commitment_ladder.on_demand_hours_count"],"dimensions":["commitment_ladder.segment"]}'
```

Defer to the completeness gate. Quote a level only when its basis is complete (`basis_usable` = 1,
then `hour_coverage_pct` = 100 and `on_demand_hours_count` > 0). Below that, the floor is an upper
bound, not the true minimum. Say so, and do not size against it.

For a database or other Reservation buy, read the fleet sizing. It returns one row per commitment
group, with all sizing precomputed:

```bash
cxm analytics query '{"measures":["reservation_sizing_view.current_od_monthly_usd","reservation_sizing_view.gross_savings_monthly_usd","reservation_sizing_view.gross_savings_annual_usd"],"dimensions":["reservation_sizing_view.commitment_purchase_quantity_floor","reservation_sizing_view.commitment_purchase_quantity_breakeven","reservation_sizing_view.seasonal_trough_ratio","reservation_sizing_view.single_month_divergence_ratio","reservation_sizing_view.commitment_group_id","reservation_sizing_view.service","reservation_sizing_view.buy_instance_type","reservation_sizing_view.region","reservation_sizing_view.engine","reservation_sizing_view.lease_contract_length","reservation_sizing_view.purchase_option"]}'
```

Size at the demand floor. Never reserve idle or dark-DR capacity. The related signals and the
coverage trend show the prerequisites and whether Commitment coverage grows or decays:

```bash
cxm analytics query '{"measures":["reservation_opt_signals_view.asset_count","reservation_opt_signals_view.monthly_cost_usd"],"dimensions":["reservation_opt_signals_view.commitment_group_id","reservation_opt_signals_view.detector"]}'
cxm analytics query '{"measures":["reservation_coverage_trend_view.node_od_equivalent_total","reservation_coverage_trend_view.commitment_covered_paid","reservation_coverage_trend_view.on_demand_paid"],"dimensions":["reservation_coverage_trend_view.commitment_group_id"],"timeDimensions":[{"dimension":"reservation_coverage_trend_view.billing_month","granularity":"month","dateRange":"last 6 months"}]}'
```

When a signal flags idle, oversized, or migratable Assets, name it in the summary as cleanup to
sequence before the buy — delete idle capacity, do not reserve it — and quote the signal's
`asset_count`. A non-reservable SKU (for example Aurora Serverless ACU usage) does not change the buy for the
reservable groups: still reserve the durable reservable core, and separately note that the
non-reservable spend is capped by autoscaling, not a reservation.

Always read the existing holdings and cross-check before you recommend a buy:

```bash
cxm analytics query '{"measures":["commitment_details_table.hourly_commitment","commitment_details_table.count","commitment_details_table.mtd_savings"],"dimensions":["commitment_details_table.commitment_type","commitment_details_table.segment","commitment_details_table.commitment_group_id","commitment_details_table.lease_contract_term","commitment_details_table.upfront","commitment_details_table.status","commitment_details_table.end_date"]}'
```

The buy is the recommended amount minus what the estate already holds. Compute the durable residual
explicitly and state the arithmetic: `residual = mct_hourly_usd − covered_ode_hourly_usd`. When that
residual is positive there is still floor to lock: you must size and recommend the buy on the
residual. A positive residual is always a buy, however small it looks next to the holdings.

A large existing holding is not saturation. Deep existing Commitment coverage — many active plans,
high lifetime or MTD savings, Commitment coverage near the floor — is not a reason to recommend
nothing; it lowers the residual, it does not zero it. Recommend nothing only when the residual itself
is zero or negative, never because the estate already holds a lot. State the residual, not the total.

## Step 3 — Size the buy

- Size to the durable floor. Never commit above the break-even redline. The band above the redline
  is negative expected value. There, reshape the workload; do not buy. Say in the summary that
  committing above the durable floor loses money and stays on demand.
- Recommend nothing only when `mct_hourly_usd` is zero — no always-on floor at all. Attribute this
  to the zero floor, not to missing data and not to existing Commitment coverage. Name the lever
  (scheduling, Spot). A non-zero floor with a positive residual always yields a buy line.
- Layer a Savings Plan in two rungs off the uncovered residual, not the gross ladder: a 3yr
  All-Upfront rung on the durable residual (`mct_hourly_usd − covered_ode_hourly_usd`, floored at
  0), and a 1yr No-Upfront rung on 80% of the uncovered surge (`0.8 × (redline_hourly_usd −
  mct_hourly_usd)`, less any surge already covered). The 3yr rung fronts cash for the durable core;
  the 1yr rung stays cash-light on the surge. Drop a rung whose residual is 0. For a Reservation buy,
  preserve each group's supplied term and purchase option.
- A Reservation buy line copies `commitment_group_id` verbatim from its fleet-sizing row. Its
  quantity is that row's `commitment_purchase_quantity_floor` (or
  `commitment_purchase_quantity_breakeven`): instances of `buy_instance_type`. Never use `reserve_quantity_*` as a quantity — it counts normalized units.
  Drop a group whose buy quantity is 0. Copy the row's `current_od_monthly_usd` onto its line.
  Before you order a line, do "Check the offers and the quantity" on the offer that it orders.
  When the line orders the row's `buy_instance_type` and `engine`, it keeps the row's quantity
  (`buy_quantity_floor` or `buy_quantity_breakeven`). If the price list cannot be read, name the
  open check in the rationale, and give no quantity for an offer that differs from the row.
  A line on an offer that differs from the row gives its saving as `unmeasured`, not the row's
  saving, and names the gap in the rationale.
- Drop a Reserved group whose gross savings are below $50/mo: the purchase effort outweighs the
  saving. Drop a group whose low `seasonal_trough_ratio` or high `single_month_divergence_ratio`
  marks a seasonal or draining fleet: a reservation strands on a shrinking pool. Name each dropped
  group and its reason in the rationale.
- When the related signals return a migration, rightsizing or generation smell for a group, the
  fleet shape changes first. Leave that group out of the Reservation buy list and name the smell to
  finish before the buy. Idle or serverless signals do not gate the buy.
- Price the rungs with the platform's figures, never by multiplying an ODE level by a discount rate
  yourself. Read the measured rate per term and payment option for the segment:
  ```bash
  cxm analytics query '{"measures":["commitment_rate_ladder.rate_1yr_no_upfront","commitment_rate_ladder.rate_3yr_all_upfront","commitment_rate_ladder.priced_share_1yr_no_upfront","commitment_rate_ladder.priced_share_3yr_all_upfront"],"dimensions":["commitment_rate_ladder.segment"]}'
  ```
  The Savings Plan simulator returns the `commitment` $/hr and `annual_savings` for a coverage
  fraction. It prices 1yr All-Upfront only and ignores other terms:
  ```bash
  cxm api GET '/commitments/simulate-sp?sp_type=Compute&coverage=0.7'
  ```
  (`sp_type` ∈ Compute, EC2Instance, Database, SageMaker.) Copy `commitment` and `annual_savings`
  straight from the response. No per-term break-even pricing is exposed yet. When a rung has no
  reported price for its term, give the residual ODE $/hr and the measured rate, and state the gap.
- Choose the instrument by fleet behaviour. Use a Compute Savings Plan for a fleet that churns
  across instance families and generations. Use a Standard Reserved Instance only for a stable
  shape (databases). State which instrument you chose and the fleet behaviour that rules out the
  alternative.

## Step 4 — EDP / PRA caution (buy side)

- When EDP/PRA data is unavailable, size the buy on the fleet floor and report only the contract
  facts that the estate provides.
- Check the commitment risk level before you recommend a buy:
  ```bash
  cxm analytics query '{"dimensions":["billing_commitment_risk.commitment_risk_level","billing_commitment_risk.has_active_pra","billing_commitment_risk.spend_declining_trend"],"timeDimensions":[{"dimension":"billing_commitment_risk.billing_month","granularity":"month","dateRange":"last 3 months"}]}'
  ```
- Never push committed spend below the EDP floor. The customer may owe AWS the shortfall, or lose
  the discount at renewal.
- Savings are gross (list price). Net of EDP/PRA, they are lower. Verify the headroom before you
  commit.
- Never state an EDP or PRA rate from memory. Each customer negotiates the discount per contract.

## Check the offers and the quantity

Do these checks for each offer, in a buy line or in code.

1. **Compare per covered unit, not per node.** `price per unit = (hourly + upfront ÷ hours in the
   term) ÷ units that one purchase supplies`. Read the units for the size and the engine
   (`Normalization Size Factor` in the price list): one cache.r7g.large supplies 4 units as Redis
   and 3.2 on another engine. Read in the service documentation which usage each offer covers. A
   Redis reservation also covers that other engine. A reservation for the other engine does not
   cover Redis. At an equal price per unit, prefer the wider coverage.
2. **Compute the quantity in the units of the node ordered.** `quantity = floor(net demand in units
   ÷ units of one node of the offer ordered)`. A quantity computed for 3.2-unit nodes and ordered
   as 4-unit Redis nodes over-buys by 25 %. Print `quantity × units` beside the net demand.
3. **Check that the offer is sold.** For every family, size, engine, region, term and payment option
   that the code or the line can reach, find the offer in the public price list. The index is
   `https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/index.json`; the region file is
   `/offers/v1.0/aws/<service code>/current/<region>/index.csv`. Some families have no Redis
   reservation in some regions (r8g, m8g, c8gn and i8ge in us-east-1). Where the offer is not sold,
   use an offer that is sold and covers the usage, or leave the usage on demand. If the price list
   cannot be read, print `unmeasured` and the error, give no ranking, and give no quantity in code
   or for an offer that differs from the row. A buy line on the row's offer keeps its quantity
   (Step 3).

## Answer shape

1. Summary: the buy in one line, the segment you sized, and the cleanup to sequence first.
2. Buy list, one line per rung or group: instrument, term and payment option, $/hr commitment (or
   quantity × `buy_instance_type` and `commitment_group_id`), annual gross saving.
3. Rationale: the residual arithmetic, each dropped group and its reason, each data gap, and each
   cross-check that stays open.

## Guardrails

- Read-only: never call write endpoints.
- Copy the platform's figures. Do not recompute them, except in "Check the offers and the
  quantity", for an offer that differs from the row.
  Net them against holdings, but never restate a savings, rate, or floor the queries did not report.
  All savings are gross (pre-EDP).
- Frame the output as loss avoided, in console dollars. Every dollar must trace to a line in the
  buy list.
- Do not use internal metric names (MCT, redline, ESR, MCR, ICR) in the summary or rationale.
- State data gaps explicitly. Never drop missing data silently.
