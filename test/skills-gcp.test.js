// The cost-drivers, cloud-context and hunt skills must work for a Google Cloud Platform organization.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const skill = (name) => readFileSync(fileURLToPath(new URL(`../skills/${name}/SKILL.md`, import.meta.url)), 'utf8');

test('cost-drivers names the Google Cloud Platform billing routes', () => {
  const text = skill('cxm-cost-drivers');
  const description = text.match(/^description: (.*)$/m)[1];
  assert.match(description, /`bq`/);
  for (const word of ['bq query', 'cloud_provider_id', 'usage_charges_only']) {
    assert.ok(text.includes(word), `cost-drivers must name ${word}`);
  }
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
