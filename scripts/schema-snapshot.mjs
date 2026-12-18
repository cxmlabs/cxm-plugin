#!/usr/bin/env node
// Refreshes test/fixtures/cxm-schema.json from the backend, for the datasets the skills name.
// Run: node scripts/schema-snapshot.mjs (needs a `cxm` session). The test reads the extractor below.
import { readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireSession } from '../plugin/src/lib/config.js';
import { schemaView } from '../plugin/src/lib/datasets.js';
import { cubeMeta } from '../plugin/src/lib/http.js';

const root = fileURLToPath(new URL('..', import.meta.url));
export const SNAPSHOT = join(root, 'test', 'fixtures', 'cxm-schema.json');

// Prefixes of dotted words in skill text that are not datasets: AWS identifiers, billing export columns, resource names and prose.
export const NOT_DATASETS = new Set([
  'aws', 'aws_ecs_cluster', 'cache', 'compute', 'db', 'detail', 'e', 'i', 'invoice', 'm5', 'r6g', 't4g', 'service', 'sku', 'structure', 'terraform',
]);

// Every markdown file a skill reads: each SKILL.md, its siblings, and the shared rules.
export function skillFiles(dir = join(root, 'plugin', 'skills')) {
  return readdirSync(dir, { recursive: true })
    .filter((p) => p.endsWith('.md') && p !== 'AGENTS.md')
    .map((p) => join(dir, p))
    .sort();
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

// Each `<dataset>.<field>` in the text, with its role when it sits in a query JSON.
// Role: measure, dimension, time (a timeDimensions entry), segment, or member (filter, order, prose).
export function skillMembers(files = skillFiles()) {
  const found = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const where = relative(root, file);
    for (const m of text.matchAll(/cxm analytics query '(\{[^']*)'/g)) {
      let query;
      try {
        query = JSON.parse(m[1]);
      } catch {
        found.push({ file: where, line: lineOf(text, m.index), error: 'query is not JSON' });
        continue;
      }
      const at = (name, role) => found.push({ file: where, name, role, line: lineOf(text, m.index) });
      for (const n of query.measures ?? []) at(n, 'measure');
      for (const n of query.dimensions ?? []) at(n, 'dimension');
      for (const n of query.segments ?? []) at(n, 'segment');
      for (const t of query.timeDimensions ?? []) at(t.dimension, 'time');
      for (const n of Array.isArray(query.order) ? query.order.map(([n]) => n) : Object.keys(query.order ?? {})) at(n, 'member');
      const walk = (f) => (f.member ?? f.dimension ? at(f.member ?? f.dimension, 'member') : [...(f.or ?? []), ...(f.and ?? [])].forEach(walk));
      (query.filters ?? []).forEach(walk);
    }
    const prose = text.replace(/cxm analytics query '[^']*'/g, (q) => q.replace(/[^\n]/g, ' '));
    for (const m of prose.matchAll(/\b([a-z][a-z0-9_]*)\.([a-z][a-z0-9_]*)\b/g)) {
      if (NOT_DATASETS.has(m[1]) || /^(md|js|mjs|json|tf|ya?ml|py|sh|com|io|g)$/.test(m[2])) continue;
      found.push({ file: where, line: lineOf(prose, m.index), name: m[0], role: 'member' });
    }
  }
  return found;
}

async function refresh() {
  const named = new Set(skillMembers().filter((m) => m.name).map((m) => m.name));
  const datasets = [...new Set([...named].map((n) => n.split('.')[0]))].sort();
  let cubes;
  try {
    cubes = await cubeMeta(await requireSession());
  } catch (error) {
    console.error(`schema fetch failed: ${error.message}`);
    process.exitCode = 1;
    return;
  }
  const snapshot = {};
  const missing = [];
  for (const dataset of datasets) {
    let schema;
    try {
      schema = schemaView(cubes, dataset).schema;
    } catch {
      schema = null;
    }
    // The view falls back to a substring match; only an exact name is the dataset.
    const exact = [].concat(schema ?? []).find((s) => s.dataset === dataset);
    if (!exact) { missing.push(dataset); continue; }
    // Segments only when a skill names them: a segment list carries words the structure test refuses.
    const names = (list) => list.map((f) => ({ name: f.name.slice(dataset.length + 1), type: f.type }));
    snapshot[dataset] = { measures: names(exact.measures), dimensions: names(exact.dimensions), segments: names(exact.segments).map((s) => s.name).filter((s) => named.has(`${dataset}.${s}`)) };
  }
  if (missing.length) {
    console.error(`not in the schema: ${missing.join(', ')}`);
    process.exitCode = 1;
    return;
  }
  writeFileSync(SNAPSHOT, `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`wrote ${Object.keys(snapshot).length} datasets to ${relative(root, SNAPSHOT)}`);
}

// Compare real paths: a symlinked checkout path (macOS /tmp) must still run the refresh.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) await refresh();
