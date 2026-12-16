import { openBrowser } from '../lib/browser.js';
import { awsDatasourceConfig } from '../lib/aws-connect.js';
import { requireSession } from '../lib/config.js';
import { orgApi } from '../lib/http.js';
import { deriveHosts } from '../lib/urls.js';

// The `?connect=` key of each integration on the integrations page.
export const SOURCES = {
  github: 'github-app',
  gitlab: 'gitlab',
  jira: 'jira',
  linear: 'linear',
  notion: 'notion',
  servicenow: 'servicenow',
  slack: 'slack',
  teams: 'microsoft-teams',
};

function getFlag(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function requireAws(argv) {
  const cloud = getFlag(argv, '--cloud') ?? 'aws';
  if (cloud !== 'aws') throw new Error(`Unsupported cloud "${cloud}". Supported: aws`);
}

const print = (value) => console.log(JSON.stringify(value, null, 2));

// A role without the permission gets 403, or 404 when the API does not show the route to that role.
function refused(err) {
  if (err.code !== 'MFA_REQUIRED' && (err.status === 403 || err.status === 404)) {
    return new Error('Access denied — your role in this organization cannot add a cloud connection. Ask an organization owner or admin to run this command.');
  }
  return err;
}

// The inputs of the integration module, named as the module names them.
export async function connectValues(argv) {
  requireAws(argv);
  const config = await requireSession();
  const { external_id, cxm_account_id } = await orgApi(config, 'GET', '/datasources/external-id');
  print({ organization: config.organizationId, cloud: 'aws', cxm_aws_account_id: cxm_account_id, cxm_external_id: external_id });
}

// The same calls as the web setup screen: discover, create, then check.
export async function connectRegister(argv) {
  requireAws(argv);
  const accountId = getFlag(argv, '--account-id');
  if (!accountId) throw new Error('connect register requires --account-id <12-digit AWS account id>');
  const prefix = getFlag(argv, '--role-prefix') ?? 'cxm';
  const lone = argv.includes('--lone-account');
  const config = await requireSession();

  let discovery;
  try {
    discovery = await orgApi(config, 'POST', '/datasources/discover/aws', {
      customer_root_account_id: accountId,
      customer_cxm_role_prefix: prefix,
      is_lone_account: lone,
      cur_bucket_name: getFlag(argv, '--cur-bucket'),
    });
  } catch (err) {
    throw refused(err);
  }
  if (!discovery.success) {
    print({ datasource_id: null, check: 'failed', details: { errors: [discovery.error?.message ?? 'Discovery failed.'], warnings: [] } });
    process.exitCode = 1;
    return;
  }

  const found = discovery.discovered_data;
  if (!found?.cur_report?.bucket_name || !found.cur_report.file_format) {
    print({ datasource_id: null, check: 'failed', details: { errors: ['No cost export found. Pass --cur-bucket <bucket> of an hourly export with resource IDs.'] } });
    process.exitCode = 1;
    return;
  }
  const awsConfig = awsDatasourceConfig({ accountId, prefix, lone, found });

  let created;
  try {
    created = await orgApi(config, 'POST', '/datasources/', { config: awsConfig, display_name: getFlag(argv, '--name') });
  } catch (err) {
    throw refused(err);
  }

  let check;
  try {
    check = await orgApi(config, 'POST', `/datasources/${created.id}/validate`);
  } catch (err) {
    // The datasource exists now, so the output keeps its id when the check call fails.
    check = { valid: false, errors: [err.message] };
  }
  print({ datasource_id: created.id, check: check.valid ? 'passed' : 'failed', details: { errors: check.errors, warnings: check.warnings } });
  if (!check.valid) process.exitCode = 1;
}

export async function connectOpen(argv, openUrl = openBrowser) {
  const key = Object.hasOwn(SOURCES, argv[0] ?? '') ? SOURCES[argv[0]] : undefined;
  if (!key) {
    console.error(`Unknown source "${argv[0] ?? ''}". Valid sources: ${Object.keys(SOURCES).join(', ')}`);
    process.exitCode = 2;
    return;
  }
  const config = await requireSession();
  const url = `${deriveHosts(config).website}/${config.organizationId}/integrations?connect=${key}`;
  openUrl(url);
  print({ url });
}
