import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';

// The config module reads its directory when it loads, so it is set before the import.
process.env.CXM_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'cxm-connect-'));
const { saveConfig } = await import('../plugin/src/lib/config.js');
const { classifyError } = await import('../plugin/src/lib/telemetry.js');
const { connectOpen, connectRegister, connectValues } = await import('../plugin/src/commands/connect.js');

saveConfig({ baseUrl: 'https://app.example.test', organizationId: 'org1', accessToken: 't' });
afterEach(() => { process.exitCode = undefined; });

// `answers` maps "METHOD path" to [status, body]. It returns the calls and the printed JSON.
function stub(t, answers) {
  const seen = { calls: [], out: [], err: [] };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const key = `${init.method} ${new URL(url).pathname.replace('/v1/org1', '')}`;
    seen.calls.push({ key, body: init.body && JSON.parse(init.body) });
    const [status, body] = answers[key] ?? [500, {}];
    return new Response(JSON.stringify(body), { status });
  });
  t.mock.method(console, 'log', (s) => seen.out.push(JSON.parse(s)));
  t.mock.method(console, 'error', (s) => seen.err.push(s));
  return seen;
}

const discovered = [200, {
  success: true,
  discovered_data: {
    aws_organization_id: 'o-abc',
    customer_root_account_id: '111122223333',
    cur_report: { bucket_name: 'cur', bucket_region: 'eu-west-1', bucket_key_prefix: null, file_format: 'parquet' },
  },
}];

test('values prints the account id and the external id', async (t) => {
  const seen = stub(t, { 'GET /datasources/external-id': [200, { external_id: 'x:org1', cxm_account_id: '123456789012' }] });
  await connectValues([]);
  assert.deepEqual(seen.out, [{ organization: 'org1', cloud: 'aws', cxm_aws_account_id: '123456789012', cxm_external_id: 'x:org1' }]);
});

test('register sends the web payload and exits 0 only on a passed check', async (t) => {
  for (const [valid, exitCode] of [[true, undefined], [false, 1]]) {
    const seen = stub(t, {
      'POST /datasources/discover/aws': discovered,
      'POST /datasources/': [201, { id: 'ds1' }],
      'POST /datasources/ds1/validate': [200, { valid, errors: valid ? [] : ['no trust'], warnings: [] }],
    });
    await connectRegister(['--cloud', 'aws', '--account-id', '111122223333']);
    assert.deepEqual(seen.calls[1].body.config, {
      type: 'aws',
      asset_crawler_role_name: 'cxm-asset-crawler',
      aws_organization_crawler_role_arn: 'arn:aws:iam::111122223333:role/cxm-organization-crawler',
      cur_bucket_name: 'cur',
      cur_bucket_region: 'eu-west-1',
      cur_bucket_key_prefix: '',
      cur_crawler_memory_mb: 4096,
      cur_crawler_role_arn: 'arn:aws:iam::111122223333:role/cxm-cur-reader',
      cur_file_format: 'Parquet',
      aws_member_account_role_name: 'cxm-asset-crawler',
      aws_organization_id: 'o-abc',
      aws_organization_root_account_id: '111122223333',
      is_lone_account: false,
    });
    assert.deepEqual(seen.out, [{ datasource_id: 'ds1', check: valid ? 'passed' : 'failed', details: { errors: valid ? [] : ['no trust'], warnings: [] } }]);
    assert.equal(process.exitCode, exitCode);
    t.mock.restoreAll();
  }
});

test('register keeps the datasource id when the check call fails', async (t) => {
  const seen = stub(t, {
    'POST /datasources/discover/aws': discovered,
    'POST /datasources/': [201, { id: 'ds1' }],
    'POST /datasources/ds1/validate': [503, { detail: 'unavailable' }],
  });
  await connectRegister(['--account-id', '111122223333']);
  assert.equal(seen.out[0].datasource_id, 'ds1');
  assert.equal(seen.out[0].check, 'failed');
  assert.equal(seen.out[0].details.errors.length, 1);
  assert.deepEqual(seen.out[0].details.warnings, []);
  assert.equal(process.exitCode, 1);
});

test('register reports a failed discovery or one without a cost export as a failed check', async (t) => {
  for (const answer of [
    { success: false, error: { error_type: 'ACCESS_DENIED', message: 'no trust' } },
    { success: true, discovered_data: { customer_root_account_id: '1', cur_report: null } },
  ]) {
    const seen = stub(t, { 'POST /datasources/discover/aws': [200, answer] });
    await connectRegister(['--account-id', '111122223333']);
    assert.equal(process.exitCode, 1);
    assert.equal(seen.out[0].check, 'failed');
    assert.equal(seen.out[0].details.errors.length, 1);
    assert.deepEqual(seen.out[0].details.warnings, []);
    assert.equal(seen.calls.some((c) => c.key === 'POST /datasources/'), false);
    t.mock.restoreAll();
    process.exitCode = undefined;
  }
});

test('register names the missing role when the API refuses the discovery or the create', async (t) => {
  for (const status of [403, 404]) for (const discover of [[status, { detail: 'Not found' }], discovered]) {
    stub(t, { 'POST /datasources/discover/aws': discover, 'POST /datasources/': [status, { detail: 'Not found' }] });
    await assert.rejects(
      connectRegister(['--account-id', '111122223333']),
      (err) => /your role in this organization cannot add a cloud connection/.test(err.message) && classifyError(err) === 'authz',
    );
    t.mock.restoreAll();
  }
});

test('register tells an MFA organization to sign in again, not to ask an owner', async (t) => {
  stub(t, { 'POST /datasources/discover/aws': discovered, 'POST /datasources/': [403, { detail: { code: 'MFA_REQUIRED' } }] });
  await assert.rejects(connectRegister(['--account-id', '111122223333']), (err) => /MFA_REQUIRED.*cxm login/.test(err.message) && !/your role/i.test(err.message));
});

test('open opens the integrations page of a known source and refuses an unknown one', async (t) => {
  const seen = stub(t, {});
  const opened = [];
  await connectOpen(['github'], (url) => opened.push(url));
  assert.deepEqual(opened, ['https://app.example.test/org1/integrations?connect=github-app']);
  assert.deepEqual(seen.out, [{ url: opened[0] }]);

  for (const name of ['nope', 'constructor']) {
    process.exitCode = undefined;
    await connectOpen([name], (url) => opened.push(url));
    assert.equal(opened.length, 1);
    assert.equal(process.exitCode, 2);
  }
  assert.match(seen.err[0], /Valid sources: github, gitlab/);
});

test('the AWS config of one account names the account and no organization', async () => {
  const { awsDatasourceConfig } = await import('../plugin/src/lib/aws-connect.js');
  const found = discovered[1].discovered_data;
  const lone = awsDatasourceConfig({ accountId: '111122223333', prefix: 'x', lone: true, found: { ...found, cur_report: { ...found.cur_report, file_format: 'CSV' } } });
  assert.equal(lone.aws_account_id, '111122223333');
  assert.equal(lone.is_lone_account, true);
  assert.equal(lone.cur_file_format, 'textORcsv');
  assert.equal(lone.cur_crawler_role_arn, 'arn:aws:iam::111122223333:role/x-cur-reader');
  assert.equal('aws_organization_id' in lone, false);
});

test('the connect skill proposes GitHub first as available in the free tier, opens it with the CLI, then offers the clouds as Premium', () => {
  const text = readFileSync(new URL('../plugin/skills/cxm-connect/SKILL.md', import.meta.url), 'utf8');
  assert.match(text, /When the file is missing, continue: the list in step 4 starts with GitHub/);
  assert.match(text, /GitHub is always line 1, ticked, available in the free tier and recommended, also when there is no discovery result/);
  const list = text.match(/What to connect\?\n([\s\S]*?)```/)[1].split('\n');
  assert.match(list[0], /\[x\] 1\. GitHub +Free tier, recommended/);
  assert.match(list[1], /\[ \] 2\. AWS +◆ Premium/);
  assert.match(text, /Premium — included during the beta\./);
  assert.match(text, /\*\*GitHub:\*\* run `cxm connect open github`/);
  assert.ok(text.indexOf('Scope is one AWS account') > text.indexOf('## 4.'), 'the AWS questions come after the pick list');
  const step3 = text.match(/## 3\.[\s\S]*?## 4\./)[0];
  assert.doesNotMatch(step3, /the plan/);
  assert.match(text, /except GitHub/);
  assert.match(text, /When no line is ticked/);
  assert.match(text, /asked after you pick it/);
  assert.match(list[2], /each source the user named/);
  assert.match(text, /When the user or the discovery result names one, show it after AWS/);
  assert.match(text, /no file or command can give/);
  assert.match(text, /unless the user named it/);
  assert.match(text, /or a source that `cxm connect open` does not accept, is not available here yet/);
  assert.match(list[1], /"Terraform in <IaC folder>\/cxm" for terraform/);
  assert.match(list[1], /CloudFormation: not available yet/);
  assert.doesNotMatch(text, /<IaC tool> in <IaC folder>\/cxm/);
  assert.match(text, /After the user installs the GitHub App/);
});
