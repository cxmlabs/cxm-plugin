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

test('cost-drivers splits the providers, puts gcp before credits and shows the credits line', () => {
  const text = skill('cxm-cost-drivers');
  assert.match(text, /list the providers/);
  assert.match(text, /only dimension/);
  assert.match(text, /once for each provider except `gcp`/);
  assert.match(text, /When `gcp` is in the list, show the list of \*\*Google Cloud Platform: cost before credits\*\* as its ranked list/);
  assert.match(text, /credits total on its own line/);
  assert.match(text, /`line_item_type` equal to `Credit` and no dimensions/);
  assert.match(text, /`costs.line_item_type` not equal to `Credit`/);
  assert.match(text, /Credits cut the cost of a Google Cloud Platform service to about 0, so the top 10 rows can omit it/);
  assert.doesNotMatch(text, /\bnet\b/);
});

test('cost-drivers gives the bq fallback with the credits sum', () => {
  const text = skill('cxm-cost-drivers');
  assert.match(text, /gcp_billing_export_resource_v1_<billing account id>/);
  assert.match(text, /gcp_billing_export_v1_<billing account id>/);
  assert.match(text, /replace each `-` with `_`/);
  assert.match(text, /`cost` is before credits/);
  assert.match(text, /AS service_name, SUM\(cost\) AS cost_before_credits/);
  assert.match(text, /SUM\(IFNULL\(\(SELECT SUM\(amount\) FROM UNNEST\(credits\)\), 0\)\) AS credits/);
  assert.match(text, /invoice\.month/);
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

test('hunt takes the projects from gcp account ids and skips a billing account id', () => {
  const text = skill('cxm-hunt');
  assert.match(text, /top `costs\.account_id` values where `costs\.cloud_provider_id` equals `gcp`/);
  assert.match(text, /Skip a billing account id/);
  assert.match(text, /gcloud projects list/);
  assert.ok(text.includes('--project'));
});

test('hunt spells each resource name form with the full prefix', () => {
  const text = skill('cxm-hunt');
  const prefix = '//compute.googleapis.com/projects/<project>/';
  for (const form of [
    'zones/<zone>/instances/<id>',
    'zones/<zone>/disks/<name>',
    'regions/<region>/addresses/<name>',
    'global/addresses/<name>',
    'global/snapshots/<name>',
  ]) {
    assert.ok(text.includes(prefix + form), `hunt must name ${prefix}${form}`);
  }
  assert.doesNotMatch(text, /<regions\/<region>/);
  assert.match(text, /Never use the `selfLink` URL/);
});

test('hunt filters costs with an or over the three asset fields', () => {
  const text = skill('cxm-hunt');
  assert.match(text, /one `or` filter over `costs\.asset_arn`, `costs\.container_asset_arn` and `costs\.asset_id`/);
  assert.match(text, /`costs\.usage_charges_only`/);
});

test('hunt keys an instance by its numeric id and keeps the name for the other kinds', () => {
  const text = skill('cxm-hunt');
  assert.match(text, /instances\/<id>/);
  assert.doesNotMatch(text, /instances\/<name>/);
  assert.match(text, /gcloud compute instances describe <name> --zone <zone> --project <project> --format="value\(id\)"/);
  assert.match(text, /A disk, an address and a snapshot use the name/);
});

test('hunt falls back to assets.arn with endsWith and location filters', () => {
  const text = skill('cxm-hunt');
  assert.match(text, /`arn` endsWith `\/<kind>\/<name>`/);
  assert.match(text, /`arn` contains `\/projects\/<project>\/zones\/<zone>\/`/);
  assert.match(text, /`arn` contains `\/projects\/<project>\/regions\/<region>\/`/);
  assert.match(text, /`arn` contains `\/projects\/<project>\/global\/`/);
  assert.doesNotMatch(text, /`arn` contains `\/projects\/<project>\/`/);
  assert.doesNotMatch(text, /`arn` contains `\/<name>`/);
});

test('hunt prices the Credit rows and warns about a committed use discount', () => {
  const text = skill('cxm-hunt');
  assert.match(text, /`costs\.line_item_type` equal to `Credit` and no segment/);
  assert.match(text, /saving after credits beside the saving before credits/);
  assert.match(text, /committed use discount saves nothing on a stop/);
});

test('hunt prices a stopped VM from its disks and addresses, and the saving as the billed cost', () => {
  const text = skill('cxm-hunt');
  assert.match(text, /stopped VM[^.]*disks and static addresses/);
  assert.match(text, /gcloud compute instances describe/);
  assert.match(text, /billed cost over the last 30 days is the monthly saving/);
  assert.match(text, /disk `source` is a `selfLink` URL/);
  assert.match(text, /put `\/\/compute\.googleapis\.com\/` before it/);
  assert.match(text, /gcloud compute addresses list --filter="address=<ip>"/);
});
