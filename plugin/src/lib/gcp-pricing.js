// Map a Google Cloud Platform machine type to a query over its hourly list price.
// The view carries the price, so nothing here computes one: the monthly rate and the vCPU count come from the platform.

const VIEW = 'pricing_gcp_machine_types';

const eq = (member, value) => ({ member: `${VIEW}.${member}`, operator: 'equals', values: [value] });

export function buildGcpMachineTypeQuery(spec) {
  if (!spec.instanceType) throw new Error('price requires --instance-type');
  if (!spec.region) throw new Error('price requires --region');
  if (spec.count !== undefined || spec.hours !== undefined) {
    throw new Error('price requires --count and --hours to be left out for gce; multiply hourly_usd');
  }
  return {
    dimensions: ['hourly_rate_usd', 'monthly_rate_usd', 'billed_vcpus', 'memory_gib'].map((d) => `${VIEW}.${d}`),
    filters: [eq('machine_type', spec.instanceType), eq('region', spec.region)],
    limit: 1,
  };
}

const sig6 = (n) => Number(n.toPrecision(6));
const cents = (n) => (Math.abs(n) >= 0.01 ? Number(n.toFixed(2)) : sig6(n));

export function summarizeGcpMachineType(rows) {
  if (!rows.length) return null;
  const num = (d) => Number(rows[0][`${VIEW}.${d}`] ?? NaN);
  const hourly = num('hourly_rate_usd');
  const monthly = num('monthly_rate_usd');
  // A rate that is not finite and positive is no rate, as `cheapest` of pricing.js has it.
  if (![hourly, monthly].every((n) => Number.isFinite(n) && n > 0)) return null;
  return {
    on_demand_list: { hourly_usd: sig6(hourly), monthly_usd: cents(monthly), savings_vs_on_demand_pct: 0 },
    committed_1yr: null,
    committed_3yr: null,
    billed_vcpus: num('billed_vcpus'),
    memory_gib: num('memory_gib'),
    hours: 730,
    count: 1,
  };
}

// cubeLoad reports a view that this organization does not have as a missing member of that view.
export const isMissingGcpPricing = (error) => String(error?.message ?? error).includes(VIEW);
