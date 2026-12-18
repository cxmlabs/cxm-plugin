// Map a third-party datasource to a query over its published unit rate. The view carries the rate, so nothing here computes one.

const VIEW = 'third_party_unit_rates';
const RATE_MEMBERS = ['datasource', 'dimension', 'unit', 'billing_period', 'unit_rate_usd', 'rate_source'];
const LISTED_MEMBERS = ['dimension', 'unit', 'billing_period'];
const RATED = { member: `${VIEW}.unit_rate_usd`, operator: 'set' };
export const RATE_LIST_LIMIT = 200;

const eq = (member, value) => ({ member: `${VIEW}.${member}`, operator: 'equals', values: [value] });
const unprefixed = (row, members) => Object.fromEntries(members.map((m) => [m, row[`${VIEW}.${m}`]]));

// The newest billing period comes first, and the CLI reads that one row.
export function buildUnitRateQuery(spec) {
  if (!spec.datasource || !spec.dimension) throw new Error('price requires --datasource and --dimension');
  return {
    dimensions: RATE_MEMBERS.map((m) => `${VIEW}.${m}`),
    filters: [eq('datasource', spec.datasource), eq('dimension', spec.dimension), RATED, ...(spec.unit ? [eq('unit', spec.unit)] : [])],
    order: [[`${VIEW}.billing_period`, 'desc'], [`${VIEW}.unit`, 'asc'], [`${VIEW}.rate_source`, 'asc']],
    limit: 1,
  };
}

export function buildRateDimensionsQuery(spec) {
  if (!spec.datasource) throw new Error('price requires --datasource');
  return {
    dimensions: LISTED_MEMBERS.map((m) => `${VIEW}.${m}`),
    filters: [eq('datasource', spec.datasource), RATED],
    order: [[`${VIEW}.billing_period`, 'desc'], [`${VIEW}.dimension`, 'asc']],
    limit: RATE_LIST_LIMIT + 1,
  };
}

export function buildRateDatasourcesQuery() {
  return { dimensions: [`${VIEW}.datasource`], filters: [RATED], order: [[`${VIEW}.datasource`, 'asc']], limit: RATE_LIST_LIMIT + 1 };
}

export const unitRateRow = (rows) => (rows[0]?.[`${VIEW}.unit_rate_usd`] != null ? unprefixed(rows[0], RATE_MEMBERS) : null);
export const rateDimensionRows = (rows) => rows.map((r) => unprefixed(r, LISTED_MEMBERS));
export const rateDatasourceNames = (rows) => rows.map((r) => r[`${VIEW}.datasource`]);

// The query layer names the whole view when the organization does not have it, and one member when the contract changed.
export const isMissingUnitRates = (error) => String(error?.message ?? error).includes(`Cube '${VIEW}' not found for path`);
