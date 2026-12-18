import { requireSession } from '../lib/config.js';
import { cubeLoad } from '../lib/http.js';
import { buildGcpMachineTypeQuery, isMissingGcpPricing, summarizeGcpMachineType } from '../lib/gcp-pricing.js';
import { buildPricingQuery, summarizePricing } from '../lib/pricing.js';
import { RATE_LIST_LIMIT, buildRateDatasourcesQuery, buildRateDimensionsQuery, buildUnitRateQuery, isMissingUnitRates, rateDatasourceNames, rateDimensionRows, unitRateRow } from '../lib/unit-rates.js';

function getFlag(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

export function priceSpec(argv) {
  return {
    service: getFlag(argv, '--service') ?? 'ec2',
    instanceType: getFlag(argv, '--instance-type'),
    region: getFlag(argv, '--region'),
    os: getFlag(argv, '--os'),
    engine: getFlag(argv, '--engine'),
    deployment: getFlag(argv, '--deployment'),
    tenancy: getFlag(argv, '--tenancy'),
    count: getFlag(argv, '--count'),
    hours: getFlag(argv, '--hours'),
  };
}

const show = (out) => console.log(JSON.stringify(out, null, 2));

// A machine type has no operating system, engine, deployment option or tenancy: say so on stderr, so the JSON stays clean.
const NOT_FOR_GCE = ['os', 'engine', 'deployment', 'tenancy'];

async function priceGcp(config, full) {
  const query = buildGcpMachineTypeQuery(full);
  const ignored = NOT_FOR_GCE.filter((k) => full[k] !== undefined);
  if (ignored.length) console.error(`${ignored.map((k) => `--${k}`).join(', ')} do not apply to Compute Engine machine types and are ignored.`);
  const spec = { service: full.service, instanceType: full.instanceType, region: full.region };
  let rows;
  try {
    rows = await cubeLoad(config, query, { maxWaitMs: 60000 });
  } catch (error) {
    if (!isMissingGcpPricing(error)) throw error;
    return show({ source: 'CloudExMachina', spec, result: 'no_gcp_datasource', hint: 'Google Cloud Platform prices need a connected Google Cloud Platform datasource.' });
  }
  const summary = summarizeGcpMachineType(rows);
  if (!summary) {
    return show({
      source: 'CloudExMachina',
      spec,
      result: 'no_rate_found',
      hint: 'Check --instance-type and --region (a region such as us-central1, not a zone). gce covers the predefined E2, N1, N2 and N2D machine types.',
    });
  }
  show({ source: 'CloudExMachina', organization: config.organizationId, spec, ...summary });
}

export function unitRateSpec(argv) {
  return {
    datasource: getFlag(argv, '--datasource'),
    dimension: getFlag(argv, '--dimension'),
    unit: getFlag(argv, '--unit'),
  };
}

export function unitRateResult(spec, rows, { organization, quantity }) {
  const rate = unitRateRow(rows);
  if (!rate) {
    return { source: 'CloudExMachina', spec, result: 'no_rate_found', datasource: spec.datasource, hint: 'Check --datasource/--dimension/--unit.' };
  }
  return { source: 'CloudExMachina', organization, spec, ...rate, ...(quantity === undefined ? {} : { quantity: Number(quantity) }) };
}

export function rateDimensionsResult(spec, rows, { organization }) {
  if (!rows.length) return { source: 'CloudExMachina', spec, result: 'no_rate_found', datasource: spec.datasource, hint: 'Check --datasource.' };
  return { source: 'CloudExMachina', organization, spec, dimensions: rateDimensionRows(rows.slice(0, RATE_LIST_LIMIT)), limit_reached: rows.length > RATE_LIST_LIMIT };
}

export function rateDatasourcesResult(rows, { organization }) {
  if (!rows.length) return { source: 'CloudExMachina', result: 'no_rate_found', hint: 'No datasource has a published rate.' };
  return { source: 'CloudExMachina', organization, datasources: rateDatasourceNames(rows.slice(0, RATE_LIST_LIMIT)), limit_reached: rows.length > RATE_LIST_LIMIT };
}

// An organization with no third-party datasource does not have the view: that is no published rate, not a fault.
async function rateRows(config, query) {
  try {
    return await cubeLoad(config, query, { maxWaitMs: 60000 });
  } catch (error) {
    if (!isMissingUnitRates(error)) throw error;
    return [];
  }
}

export async function unitRate(config, argv) {
  const organization = config.organizationId;
  const spec = unitRateSpec(argv);
  if (!spec.datasource) return show(rateDatasourcesResult(await rateRows(config, buildRateDatasourcesQuery()), { organization }));
  if (!spec.dimension) return show(rateDimensionsResult(spec, await rateRows(config, buildRateDimensionsQuery(spec)), { organization }));
  const quantity = getFlag(argv, '--quantity');
  if (quantity !== undefined && !Number.isFinite(Number(quantity))) throw new Error('price requires --quantity to be a number');
  show(unitRateResult(spec, await rateRows(config, buildUnitRateQuery(spec)), { organization, quantity }));
}

export async function price(argv) {
  const config = await requireSession();
  if (argv.includes('--datasource')) return unitRate(config, argv);
  const spec = priceSpec(argv);
  if (String(spec.service).toLowerCase() === 'gce') return priceGcp(config, spec);

  const { count: countFlag, hours: hoursFlag, ...awsSpec } = spec; // count and hours stay out of the AWS spec: the summary carries them
  const count = Number(countFlag ?? 1);
  const hours = Number(hoursFlag ?? 730);

  const rows = await cubeLoad(config, buildPricingQuery(awsSpec), { maxWaitMs: 60000 });
  const summary = summarizePricing(rows, { hours, count });

  if (!summary) return show({ source: 'CloudExMachina', spec: awsSpec, result: 'no_rate_found', hint: 'Check --service/--instance-type/--region/--os/--engine/--deployment.' });
  show({ source: 'CloudExMachina', organization: config.organizationId, spec: awsSpec, ...summary });
}
