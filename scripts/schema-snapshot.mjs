#!/usr/bin/env node
// Refreshes test/fixtures/cxm-schema.json from the backend, for the datasets the skills name.
// Run: node scripts/schema-snapshot.mjs (needs a `cxm` session). The test reads the extractor below.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
export const SNAPSHOT = join(root, 'test', 'fixtures', 'cxm-schema.json');

// Prefixes of dotted words in skill text that are not datasets: AWS identifiers and prose.
export const NOT_DATASETS = new Set([
  'aws', 'aws_ecs_cluster', 'cache', 'db', 'detail', 'e', 'i', 'm5', 'r6g', 't4g', 'structure',
]);

// Every markdown file a skill reads: each SKILL.md, its siblings, and the shared rules.
export function skillFiles(dir = join(root, 'skills')) {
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
    const roles = new Map();
    for (const m of text.matchAll(/cxm analytics query '(\{[^']*)'/g)) {
      let query;
      try {
        query = JSON.parse(m[1]);
      } catch {
        found.push({ file: where, line: lineOf(text, m.index), error: 'query is not JSON' });
        continue;
      }
      const at = (name, role) => roles.set(`${m.index}:${name}`, { name, role, line: lineOf(text, m.index) });
      for (const n of query.measures ?? []) at(n, 'measure');
      for (const n of query.dimensions ?? []) at(n, 'dimension');
      for (const n of query.segments ?? []) at(n, 'segment');
      for (const t of query.timeDimensions ?? []) at(t.dimension, 'time');
      for (const n of Object.keys(query.order ?? {})) at(n, 'member');
      const walk = (f) => (f.member ? at(f.member, 'member') : [...(f.or ?? []), ...(f.and ?? [])].forEach(walk));
      (query.filters ?? []).forEach(walk);
      for (const r of roles.values()) found.push({ file: where, ...r });
      roles.clear();
    }
    const prose = text.replace(/cxm analytics query '[^']*'/g, (q) => q.replace(/[^\n]/g, ' '));
    for (const m of prose.matchAll(/\b([a-z][a-z0-9_]*)\.([a-z][a-z0-9_]*)\b/g)) {
      if (NOT_DATASETS.has(m[1]) || /^(md|js|mjs|json|tf|ya?ml|py|sh|com|io|g)$/.test(m[2])) continue;
      found.push({ file: where, line: lineOf(prose, m.index), name: m[0], role: 'member' });
    }
  }
  return found;
}

function refresh() {
  const named = new Set(skillMembers().filter((m) => m.name).map((m) => m.name));
  const datasets = [...new Set([...named].map((n) => n.split('.')[0]))].sort();
  const cxm = join(root, 'bin', 'cxm.js');
  const snapshot = {};
  const missing = [];
  for (const dataset of datasets) {
    let schema;
    try {
      schema = JSON.parse(execFileSync(process.execPath, [cxm, 'analytics', 'schema', dataset], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })).schema;
    } catch {
      schema = null;
    }
    // The CLI falls back to a substring match; only an exact name is the dataset.
    const exact = [].concat(schema ?? []).find((s) => s.dataset === dataset);
    if (!exact) { missing.push(dataset); continue; }
    // Segments only when a skill names them: a segment list carries words the structure test refuses.
    const names = (list) => list.map((f) => ({ name: f.name.slice(dataset.length + 1), type: f.type }));
    snapshot[dataset] = { measures: names(exact.measures), dimensions: names(exact.dimensions), segments: names(exact.segments).map((s) => s.name).filter((s) => named.has(`${dataset}.${s}`)) };
  }
  writeFileSync(SNAPSHOT, `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`wrote ${Object.keys(snapshot).length} datasets to ${relative(root, SNAPSHOT)}`);
  if (missing.length) {
    console.error(`not in the schema: ${missing.join(', ')}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) refresh();
