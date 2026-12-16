import { openBrowser } from '../lib/browser.js';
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

  const discovery = await orgApi(config, 'POST', '/datasources/discover/aws', {
    customer_root_account_id: accountId,
    customer_cxm_role_prefix: prefix,
    is_lone_account: lone,
    cur_bucket_name: getFlag(argv, '--cur-bucket'),
  });
  if (!discovery.success) {
    print({ datasource_id: null, check: 'failed', details: discovery.error });
    process.exitCode = 1;
    return;
  }

  const found = discovery.discovered_data;
  const role = (name) => `arn:aws:iam::${accountId}:role/${prefix}-${name}`;
  const base = {
    type: 'aws',
    asset_crawler_role_name: `${prefix}-asset-crawler`,
    aws_organization_crawler_role_arn: role('organization-crawler'),
    cur_bucket_name: found.cur_report.bucket_name,
    cur_bucket_region: found.cur_report.bucket_region,
    cur_bucket_key_prefix: found.cur_report.bucket_key_prefix || '',
    cur_crawler_memory_mb: 4096,
    cur_crawler_role_arn: role('cur-reader'),
    // The API accepts these two spellings only.
    cur_file_format: found.cur_report.file_format.toLowerCase() === 'parquet' ? 'Parquet' : 'textORcsv',
  };
  const awsConfig = lone
    ? { ...base, aws_account_id: accountId, is_lone_account: true }
    : {
        ...base,
        aws_member_account_role_name: `${prefix}-asset-crawler`,
        aws_organization_id: found.aws_organization_id,
        aws_organization_root_account_id: found.customer_root_account_id,
        is_lone_account: false,
      };

  let created;
  try {
    created = await orgApi(config, 'POST', '/datasources/', { config: awsConfig, display_name: getFlag(argv, '--name') });
  } catch (err) {
    // The API answers 404 to a role without the permission, so the route stays hidden.
    if (err.status === 403 || err.status === 404) {
      throw new Error('Your role in this organization cannot add a cloud connection. Ask an organization owner or admin to run this command.');
    }
    throw err;
  }

  const check = await orgApi(config, 'POST', `/datasources/${created.id}/validate`);
  print({ datasource_id: created.id, check: check.valid ? 'passed' : 'failed', details: { errors: check.errors, warnings: check.warnings } });
  if (!check.valid) process.exitCode = 1;
}

export async function connectOpen(argv, openUrl = openBrowser) {
  const key = SOURCES[argv[0]];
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
