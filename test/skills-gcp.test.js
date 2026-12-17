// The cost-drivers, cloud-context and hunt skills must work for a Google Cloud Platform organization.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const skill = (name) => readFileSync(new URL(`../skills/${name}/SKILL.md`, import.meta.url), 'utf8');

test('cost-drivers names the Google Cloud Platform billing routes', () => {
  const text = skill('cxm-cost-drivers');
  const description = text.match(/^description: (.*)$/m)[1];
  assert.match(description, /`bq`/);
  for (const word of ['bq query', 'cloud_provider_id', 'usage_charges_only']) {
    assert.ok(text.includes(word), `cost-drivers must name ${word}`);
  }
});

test('cost-drivers lists the providers and runs the before-credits query for gcp', () => {
  const text = skill('cxm-cost-drivers');
  assert.match(text, /list the providers/);
  assert.match(text, /only dimension/);
  assert.match(text, /each provider except `gcp`/);
  assert.match(text, /When `gcp`\s+is in the list, show the list of \*\*Google Cloud Platform: cost before credits\*\* in its place/);
  assert.match(text, /no dimensions/);
  assert.match(text, /AS service_name, SUM\(cost\) AS cost_before_credits/);
  assert.match(text, /UNNEST\(credits\)/);
  assert.match(text, /`cost` is before credits/);
  assert.match(text, /so the top 10 rows can leave it out/);
});

test('cloud-context names gcloud and assets.arn', () => {
  const text = skill('cxm-cloud-context');
  for (const word of ['gcloud', 'assets.arn']) {
    assert.ok(text.includes(word), `cloud-context must name ${word}`);
  }
});

test('hunt names gcloud and usage_charges_only', () => {
  const text = skill('cxm-hunt');
  for (const word of ['gcloud', 'usage_charges_only']) {
    assert.ok(text.includes(word), `hunt must name ${word}`);
  }
});

test('hunt names the resource name form, assets.arn and --project', () => {
  const text = skill('cxm-hunt');
  for (const word of ['//compute.googleapis.com/', 'assets.arn', '--project']) {
    assert.ok(text.includes(word), `hunt must name ${word}`);
  }
});

test('hunt spells the full prefix, endsWith and the billed cost sentence', () => {
  const text = skill('cxm-hunt');
  assert.ok(text.includes('//compute.googleapis.com/projects/<project>/global/snapshots/<name>'));
  assert.ok(text.includes('global>/addresses/<name>'));
  assert.match(text, /endsWith/);
  assert.doesNotMatch(text, /`arn` contains `\/<name>`/);
  assert.match(text, /billed cost over the last\s+30 days is the monthly saving/);
});
