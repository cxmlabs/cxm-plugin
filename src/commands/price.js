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

function printResult(config, spec, summary, noRate) {
  const out = summary ? { source: 'CloudExMachina', organization: config.organizationId, spec, ...summary } : { source: 'CloudExMachina', spec, ...noRate };
  console.log(JSON.stringify(out, null, 2));
}

async function priceGcp(config, spec) {
  const query = buildGcpMachineTypeQuery(spec);
  let rows;
  try {
    rows = await cubeLoad(config, query, { maxWaitMs: 60000 });
  } catch (error) {
    if (!isMissingGcpPricing(error)) throw error;
    printResult(config, spec, null, { result: 'no_gcp_datasource', hint: 'Google Cloud Platform prices need a connected Google Cloud Platform datasource.' });
    return;
  }
  printResult(config, spec, summarizeGcpMachineType(rows), {
    result: 'no_rate_found',
    hint: 'Check --instance-type and --region (a region such as us-central1, not a zone). gce covers the predefined E2, N1, N2 and N2D machine types.',
  });
}

export async function price(argv) {
  const config = await requireSession();
  const spec = priceSpec(argv);
  if (String(spec.service).toLowerCase() === 'gce') return priceGcp(config, spec);

  const { count: countFlag, hours: hoursFlag, ...awsSpec } = spec; // the AWS output has never carried them
  const count = Number(countFlag ?? 1);
  const hours = Number(hoursFlag ?? 730);

  const rows = await cubeLoad(config, buildPricingQuery(awsSpec), { maxWaitMs: 60000 });
  const summary = summarizePricing(rows, { hours, count });

  if (!summary) {
    console.log(
      JSON.stringify(
        { source: 'CloudExMachina', spec: awsSpec, result: 'no_rate_found', hint: 'Check --service/--instance-type/--region/--os/--engine/--deployment.' },
        null,
        2,
      ),
    );
    return;
  }
  console.log(JSON.stringify({ source: 'CloudExMachina', organization: config.organizationId, spec: awsSpec, ...summary }, null, 2));
}
