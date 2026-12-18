// The cost-drivers, cloud-context and hunt skills must work for a Google Cloud Platform organization.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const skill = (name) => readFileSync(new URL(`../plugin/skills/${name}/SKILL.md`, import.meta.url), 'utf8');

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
  assert.match(text, /`line_item_type` equal to `Credit`\.\nUse `costs\.billing_currency` as the only dimension/);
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
  assert.match(text, /invoice\.month = "YYYYMM"/);
  assert.doesNotMatch(text, /invoice\.month = "2026/);
});

test('cloud-context names gcloud and assets.arn', () => {
  const text = skill('cxm-cloud-context');
  for (const word of ['gcloud', 'assets.arn']) {
    assert.ok(text.includes(word), `cloud-context must name ${word}`);
  }
  assert.match(text, /one `or` filter over `asset_arn`, `container_asset_arn` and `asset_id`/);
  assert.doesNotMatch(text, /join `costs\.asset_id` to `assets\.arn`/);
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
  assert.match(text, /equals `gcp`, ranked with the segment `costs\.usage_charges_only`/);
  assert.match(text, /Credits cut the cost of each project to about 0/);
  assert.match(text, /Skip a billing account id/);
  assert.match(text, /gcloud projects list/);
  assert.ok(text.includes('--project'));
});

test('hunt spells each resource name form with the full prefix', () => {
  const text = skill('cxm-hunt');
  const number = '//compute.googleapis.com/projects/<project number>/';
  for (const form of [
    'zones/<zone>/instances/<id>',
    'zones/<zone>/disk/<id>',
    'regions/<region>/disk/<id>',
    'regions/<region>/addresses/<id>',
    'global/addresses/<id>',
  ]) {
    assert.ok(text.includes(number + form), `hunt must name ${number}${form}`);
  }
  assert.ok(text.includes('//compute.googleapis.com/projects/<project>/global/snapshots/<name>'));
  assert.match(text, /snapshot form is not confirmed/);
  assert.doesNotMatch(text, /disks\/<name>/);
  assert.doesNotMatch(text, /addresses\/<name>/);
  assert.doesNotMatch(text, /<regions\/<region>/);
  assert.match(text, /Never use the `selfLink` URL/);
  assert.match(text, /disk, address and project number forms are not confirmed against a billing export/);
  assert.doesNotMatch(text, /data contract/);
});

test('hunt filters costs with an or over the three asset fields', () => {
  const text = skill('cxm-hunt');
  assert.match(text, /one `or` filter over `costs\.asset_arn`, `costs\.container_asset_arn` and `costs\.asset_id`/);
  assert.match(text, /`costs\.usage_charges_only`/);
  assert.match(text, /`costs\.billing_currency` as a dimension/);
  assert.match(text, /convert no currency/i);
  assert.match(text, /Sum only amounts of one `costs\.billing_currency`/);
});

test('hunt reads the project number and each numeric id from gcloud', () => {
  const text = skill('cxm-hunt');
  assert.match(text, /gcloud projects describe <project> --format="value\(projectNumber\)"/);
  for (const cmd of [
    'instances describe <name> --zone <zone>',
    'disks describe <name> --zone <zone>',
    'disks describe <name> --region <region>',
    'addresses describe <name> --region <region>',
    'addresses describe <name> --global',
  ]) {
    assert.ok(text.includes(`gcloud compute ${cmd} --project <project> --format="value(id)"`), cmd);
  }
  assert.doesNotMatch(text, /instances\/<name>/);
  assert.doesNotMatch(text, /A disk, an address and a snapshot use the name/);
});

test('hunt uses --project <project>, never --project <id>', () => {
  const text = skill('cxm-hunt');
  assert.doesNotMatch(text, /--project <id>/);
  assert.match(text, /--project <project>/);
});

test('hunt falls back to assets.arn with endsWith and location filters', () => {
  const text = skill('cxm-hunt');
  assert.match(text, /When the `or` filter returns no row, use the fallback on `assets\.arn`/);
  assert.match(text, /`arn` endsWith `\/<kind>\/<id>`/);
  assert.match(text, /`kind` is `instances`, `disk` or `addresses`/);
  assert.match(text, /zonal instance or zonal disk: `arn` contains `\/zones\/<zone>\/`/);
  assert.match(text, /regional disk or regional address: `arn` contains `\/regions\/<region>\/`/);
  assert.match(text, /global address: `arn` contains `\/global\/`/);
  assert.match(text, /The values are `\/projects\/<project number>\/` and `\/projects\/<project>\/`/);
  assert.match(text, /with no project number: its `arn` holds the project id/);
  assert.match(text, /snapshot: `arn` contains `\/global\/snapshots\/`/);
  assert.match(text, /`\/snapshots\/<name>` and `\/snapshots\/<id>`/);
  assert.match(text, /gcloud compute snapshots describe <name> --project <project> --format="value\(id\)"/);
  assert.match(text, /For every resource, add one more `arn` contains filter/);
  assert.doesNotMatch(text, /`arn` contains `\/projects\/<project>\/`/);
  assert.doesNotMatch(text, /`arn` contains `\/<name>`/);
});

test('hunt calls a finding unmeasured when both lookups return nothing, never 0', () => {
  const text = skill('cxm-hunt');
  assert.match(text, /When both queries return no row, the finding is `unmeasured`\. Surface an `unmeasured` finding/);
  assert.match(text, /Never price it at 0/);
  assert.match(text, /or `unmeasured` for a Google Cloud Platform finding/);
  assert.match(text, /so each finding has an amount per month with its currency, or is `unmeasured`/);
});

test('hunt and cost-drivers use costs.sum_current_unblended_cost', () => {
  assert.doesNotMatch(skill('cxm-cost-drivers'), /costs\.sum_unblended_cost/);
  assert.equal(skill('cxm-cost-drivers').match(/costs\.sum_current_unblended_cost/g).length, 2);
  assert.match(skill('cxm-hunt'), /measure `costs\.sum_current_unblended_cost`/);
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
  assert.match(text, /disk `source` is a `selfLink` URL\. Take the disk name and its zone or region from it/);
  assert.match(text, /source` holds `regions\/`, the disk is a regional disk/);
  assert.match(text, /Get the disk id with the zonal disk or regional disk `describe` command of the list of numeric ids/);
  assert.doesNotMatch(text, /the step above|the list above/);
  assert.doesNotMatch(text, /Keep `projects\/<project>\/zones/);
  assert.match(text, /gcloud compute addresses list --filter="address=<ip>" --project <project> --format="value\(name,region,id\)"/);
  assert.match(text, /`autoDelete` false survives the VM/);
  assert.match(text, /gcloud compute addresses delete/);
  assert.match(text, /disks\[\]\.autoDelete/);
  assert.match(text, /`region` prints a URL: use its last segment/);
  assert.match(text, /empty `region` means a global address/);
});

test('cost-drivers queries billing_currency and adds no two currencies', () => {
  const text = skill('cxm-cost-drivers');
  assert.match(text, /"costs\.billing_currency", "costs\.product_service_name"/);
  assert.match(text, /Use `costs\.billing_currency` as the only dimension/);
  assert.match(text, /once for each currency, with a `costs\.billing_currency` equals filter/);
  assert.match(text, /once with `costs\.billing_currency` as the only dimension and no limit/);
  assert.doesNotMatch(text, /When the credits query returns more than one/);
  assert.match(text, /show one ranked list for each currency/);
  assert.match(text, /Never add amounts of different currencies/);
});
