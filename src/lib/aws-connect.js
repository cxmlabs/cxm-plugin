// The datasource config of the web setup screen, from the discovery answer.
export function awsDatasourceConfig({ accountId, prefix, lone, found }) {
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
  if (lone) return { ...base, aws_account_id: accountId, is_lone_account: true };
  return {
    ...base,
    aws_member_account_role_name: `${prefix}-asset-crawler`,
    aws_organization_id: found.aws_organization_id,
    aws_organization_root_account_id: found.customer_root_account_id,
    is_lone_account: false,
  };
}
