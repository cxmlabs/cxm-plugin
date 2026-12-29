// The changelog must state what the skills and the schema snapshot state about the GitHub Actions data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
const entry = (start) => changelog.split('\n').find((line) => line.startsWith(start)) ?? '';

test('the job merge entry gives the share of runs that bill at least one minute more', () => {
  assert.ok(entry('- GitHub Actions job merges:').includes('the share of runs that bill at least one minute more than the plan claims'));
  assert.ok(!changelog.includes('bill one more minute than the plan claims'));
});

test('the CI minutes entry says what the dataset of the job run time holds', () => {
  const text = entry('- `cxm-cost-of-change`: the CI minutes of one run');
  const stated = ['`github_workflow_jobs`', 'the count of jobs', 'the billed minutes', 'the median and the 95th percentile of the run time',
    'organization, repository, workflow path, base job name, SKU and event', 'divides the billed minutes by the count of jobs', 'average'];
  for (const words of stated) assert.ok(text.includes(words), words);
  assert.ok(!changelog.includes('the run time of each job in the last 30 days'));
});
