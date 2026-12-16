import { requireSession } from '../lib/config.js';
import { cubeLoad } from '../lib/http.js';
import { buildGcpMachineTypeQuery, isMissingGcpPricing, summarizeGcpMachineType } from '../lib/gcp-pricing.js';
import { buildPricingQuery, summarizePricing } from '../lib/pricing.js';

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

async function priceGcp(config, spec) {
  const query = buildGcpMachineTypeQuery(spec);
  let rows;
  try {
    rows = await cubeLoad(config, query, { maxWaitMs: 60000 });
  } catch (error) {
    if (!isMissingGcpPricing(error)) throw error;
    return show({ source: 'CloudExMachina', spec, result: 'no_gcp_datasource', hint: 'Google Cloud Platform prices need a connected Google Cloud Platform datasource.' });
  }
  const summary = summarizeGcpMachineType(rows);
  if (!summary) return show({ source: 'CloudExMachina', spec: awsSpec, result: 'no_rate_found', hint: 'Check --service/--instance-type/--region/--os/--engine/--deployment.' });
  show({ source: 'CloudExMachina', organization: config.organizationId, spec: awsSpec, ...summary });
}
