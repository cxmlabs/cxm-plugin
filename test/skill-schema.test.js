// Every dataset field a skill names must exist in the schema, in the place the query puts it.
// The snapshot is test/fixtures/cxm-schema.json; refresh it with: node scripts/schema-snapshot.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SNAPSHOT, skillMembers } from '../scripts/schema-snapshot.mjs';

const schema = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
const members = skillMembers();

// Returns the defect of one member, or null when the schema holds it in the right place.
function defect({ name, role }) {
  const [dataset, field] = name.split('.');
  const cube = schema[dataset];
  if (!cube) return `dataset ${dataset} is not in the schema`;
  const measure = cube.measures.find((f) => f.name === field);
  const dimension = cube.dimensions.find((f) => f.name === field);
  const segment = cube.segments.includes(field);
  if (!measure && !dimension && !segment) return `${dataset} has no field ${field}`;
  if (role === 'measure' && !measure) return 'is not a measure';
  if (role === 'dimension' && !dimension) return 'is not a dimension';
  if (role === 'segment' && !segment) return 'is not a segment';
  if (role === 'time' && dimension?.type !== 'time') return 'is not a time dimension';
  return null;
}

test('the skills name at least one dataset field', () => {
  assert.ok(members.filter((m) => m.name).length > 50, 'the extractor found almost nothing — check its patterns');
});

test('every query a skill gives is valid JSON', () => {
  assert.deepEqual(members.filter((m) => m.error).map((m) => `${m.file}:${m.line}`), []);
});

test('every dataset field a skill names exists in the schema, as the query uses it', () => {
  const offenders = members
    .filter((m) => m.name)
    .map((m) => ({ ...m, defect: defect(m) }))
    .filter((m) => m.defect)
    .map((m) => `${m.file}:${m.line} ${m.name} (${m.role}): ${m.defect}`);
  assert.deepEqual(offenders, [], 'read the field with `cxm analytics schema <dataset>`, or refresh the snapshot');
});

test('the defect check refuses a wrong placement', () => {
  const [dataset, cube] = Object.entries(schema).find(([, c]) => c.measures.length && c.dimensions.length);
  assert.equal(defect({ name: `${dataset}.${cube.measures[0].name}`, role: 'dimension' }), 'is not a dimension');
  assert.equal(defect({ name: `${dataset}.${cube.dimensions[0].name}`, role: 'measure' }), 'is not a measure');
  assert.match(defect({ name: `${dataset}.no_such_field`, role: 'member' }), /has no field/);
  assert.match(defect({ name: 'no_such_dataset.x', role: 'member' }), /not in the schema/);
});

test('the extractor reads array order and dimension filters', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'skill-')), 'SKILL.md');
  writeFileSync(file, `cxm analytics query '{"order":[["a.x","desc"]],"filters":[{"dimension":"b.y","operator":"set"}]}'\n`);
  assert.deepEqual(skillMembers([file]).map((m) => m.name).sort(), ['a.x', 'b.y']);
});

test('the snapshot holds the members that the schema published after the last refresh', () => {
  const has = (dataset, place, name, type) => schema[dataset][place].some((f) => f.name === name && f.type === type);
  assert.ok(has('assets', 'measures', 'max_last_seen_at', 'number'));
  assert.ok(has('inventory_crawl_manifest', 'dimensions', 'last_success_sync_time', 'time'));
  assert.ok(has('reservation_sizing_view', 'dimensions', 'buy_cache_engine', 'string'));
  assert.ok(has('reservation_sizing_view', 'dimensions', 'current_covered_normalized_units', 'number'));
});

test('the snapshot holds only names and types', () => {
  for (const [dataset, cube] of Object.entries(schema)) {
    assert.deepEqual(Object.keys(cube), ['measures', 'dimensions', 'segments'], dataset);
    for (const field of [...cube.measures, ...cube.dimensions]) assert.deepEqual(Object.keys(field), ['name', 'type'], `${dataset}.${field.name}`);
    for (const segment of cube.segments) assert.equal(typeof segment, 'string', dataset);
  }
});
