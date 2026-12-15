import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const dir = mkdtempSync(join(tmpdir(), 'cxm-price-'));
process.env.CXM_CONFIG_DIR = dir;
writeFileSync(join(dir, 'credentials.json'), JSON.stringify({ accessToken: 't', organizationId: 'org-1', baseUrl: 'https://example.test' }));
const { price } = await import('../src/commands/price.js');

const V = 'pricing_gcp_machine_types';
const gce = ['--service', 'GCE', '--instance-type', 'e2-standard-4', '--region', 'us-central1'];

// Run the command against one stubbed answer of the query service and return the JSON it prints.
async function run(t, argv, answer) {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: !answer.error, status: answer.error ? 400 : 200, json: async () => answer }));
  let out = '';
  t.mock.method(console, 'log', (s) => { out += s; });
  await price(argv);
  return JSON.parse(out);
}

test('gce prints the list price of the first row, in any letter case', async (t) => {
  const r = await run(t, gce, {
    data: [{ [`${V}.hourly_rate_usd`]: '0.13402284', [`${V}.monthly_rate_usd`]: '97.8366732', [`${V}.billed_vcpus`]: '4', [`${V}.memory_gib`]: '16' }],
  });
  assert.equal(r.organization, 'org-1');
  assert.deepEqual(r.on_demand_list, { hourly_usd: 0.134023, monthly_usd: 97.84, savings_vs_on_demand_pct: 0 });
  assert.equal(r.committed_1yr, null);
});

test('gce with no row says no_rate_found and names the machine families', async (t) => {
  const r = await run(t, gce, { data: [] });
  assert.equal(r.result, 'no_rate_found');
  assert.match(r.hint, /predefined E2, N1, N2 and N2D/);
});

test('gce on an organization with no Google Cloud Platform datasource says no_gcp_datasource', async (t) => {
  const r = await run(t, gce, { error: `'${V}.hourly_rate_usd' not found for path` });
  assert.equal(r.result, 'no_gcp_datasource');
});

test('gce rethrows an error that is not a missing view, and refuses --count', async (t) => {
  await assert.rejects(run(t, gce, { error: 'boom' }), /boom/);
  await assert.rejects(run(t, [...gce, '--count', '2'], { data: [] }), /price requires --count and --hours/);
});

test('the AWS output does not carry --count or --hours in its spec', async (t) => {
  const r = await run(t, ['--instance-type', 'm5.large', '--region', 'eu-west-3', '--count', '2'], {
    data: [{ 'pricing_rates.pricing_model': 'ON_DEMAND', 'pricing_rates.unit': 'Hrs', 'pricing_rates.amortized_rate_per_unit_usd': '0.1' }],
  });
  assert.equal(r.on_demand_list.monthly_usd, 146);
  assert.equal(r.count, 2);
  assert.equal('count' in r.spec, false);
});
