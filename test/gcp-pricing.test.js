import assert from 'node:assert/strict';
import { test } from 'node:test';
import { priceSpec } from '../plugin/src/commands/price.js';
import { buildGcpMachineTypeQuery, isMissingGcpPricing, summarizeGcpMachineType } from '../plugin/src/lib/gcp-pricing.js';
import { classifyError } from '../plugin/src/lib/telemetry.js';

const V = 'pricing_gcp_machine_types';
const spec = { service: 'gce', instanceType: 'e2-standard-4', region: 'us-central1' };

test('gce query reads the machine type view with a machine type filter and a region filter', () => {
  const q = buildGcpMachineTypeQuery(spec);
  assert.deepEqual(q.dimensions, [`${V}.hourly_rate_usd`, `${V}.monthly_rate_usd`, `${V}.billed_vcpus`, `${V}.memory_gib`]);
  assert.deepEqual(q.filters, [
    { member: `${V}.machine_type`, operator: 'equals', values: ['e2-standard-4'] },
    { member: `${V}.region`, operator: 'equals', values: ['us-central1'] },
  ]);
});

test('gce query requires an instance type and a region', () => {
  assert.throws(() => buildGcpMachineTypeQuery({ service: 'gce', region: 'us-central1' }), /price requires --instance-type/);
  assert.throws(() => buildGcpMachineTypeQuery({ service: 'gce', instanceType: 'e2-standard-4' }), /price requires --region/);
});

test('gce summary rounds the hourly rate to 6 digits and the monthly rate to cents, with no committed layer', () => {
  const s = summarizeGcpMachineType([
    {
      [`${V}.hourly_rate_usd`]: '0.13402284',
      [`${V}.monthly_rate_usd`]: '97.8366732',
      [`${V}.billed_vcpus`]: '4',
      [`${V}.memory_gib`]: '16',
    },
  ]);
  assert.deepEqual(s, {
    on_demand_list: { hourly_usd: 0.134023, monthly_usd: 97.84, savings_vs_on_demand_pct: 0 },
    committed_1yr: null,
    committed_3yr: null,
    billed_vcpus: 4,
    memory_gib: 16,
    hours: 730,
    count: 1,
  });
  assert.equal(summarizeGcpMachineType([]), null);
});

test('gce refuses --count and --hours, and the refusal is bad_input', () => {
  for (const extra of [{ count: '2' }, { hours: '100' }]) {
    assert.throws(
      () => buildGcpMachineTypeQuery({ ...spec, ...extra }),
      (e) => /price requires --count and --hours to be left out for gce; multiply hourly_usd/.test(e.message) && classifyError(e) === 'bad_input',
    );
  }
});

test('a missing machine type view is told apart from another error', () => {
  assert.equal(isMissingGcpPricing(new Error("CubeJS error: 'pricing_gcp_machine_types.hourly_rate_usd' not found for path")), true);
  assert.equal(isMissingGcpPricing(new Error('CubeJS error: timeout')), false);
});

test('price reads --count and --hours as raw flag values', () => {
  const s = priceSpec(['--service', 'gce', '--count', '2', '--hours', '10']);
  assert.equal(s.count, '2');
  assert.equal(s.hours, '10');
  assert.equal(priceSpec([]).count, undefined);
  assert.equal(priceSpec([]).hours, undefined);
});

test('gce query ignores --os, --engine, --deployment and --tenancy', () => {
  assert.deepEqual(buildGcpMachineTypeQuery({ ...spec, os: 'Windows', engine: 'x', deployment: 'y', tenancy: 'Dedicated' }), buildGcpMachineTypeQuery(spec));
});

test('gce summary is null unless both rates are finite and above 0', () => {
  const good = { [`${V}.hourly_rate_usd`]: '0.13', [`${V}.monthly_rate_usd`]: '97.8', [`${V}.billed_vcpus`]: '4', [`${V}.memory_gib`]: '16' };
  assert.notEqual(summarizeGcpMachineType([good]), null);
  for (const bad of [null, '', '0', undefined, 'x']) {
    for (const member of ['hourly_rate_usd', 'monthly_rate_usd']) {
      assert.equal(summarizeGcpMachineType([{ ...good, [`${V}.${member}`]: bad }]), null, `${member} ${bad}`);
    }
  }
});
