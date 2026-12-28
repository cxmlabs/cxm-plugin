// Structural tests: they read the repository as text and refuse a shape. Nothing here
// exercises behaviour, so a failure names a rule rather than a bug — the rules are the ones
// written down in AGENTS.md, and a rule nothing checks is a rule that drifts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

test('github-actions-reference', () => {
  const reference = 'github-actions.md';
  const path = `plugin/skills/cxm-${reference}`;
  assert.ok(existsSync(join(root, path)), 'the shared GitHub Actions reference must exist');
  for (const caller of ['cxm-waste/SKILL.md', 'cxm-cost-of-change/measurement.md']) {
    assert.ok(read(`plugin/skills/${caller}`).includes(`](../cxm-${reference})`), `${caller} must link to the reference`);
  }
  const contents = read(path);
  for (const detector of [
    'github_actions_short_job_rounding',
    'github_actions_x64_runner',
    'github_actions_matrix_job_merge',
  ]) {
    assert.ok(contents.includes(`\`${detector}\``), `the reference must name ${detector}`);
  }
  assert.ok(
    contents.includes('"member":"smells.status","operator":"equals","values":["pending","qualified"]'),
    'the findings query must include pending and qualified smells',
  );
  assert.ok(contents.includes('same name'), 'the reference must say how to count runs of workflows with one name');
});

const tracked = (pattern) =>
  spawnSync('git', ['ls-files', pattern], { cwd: root, encoding: 'utf8' }).stdout.split('\n').filter(Boolean);

const skills = readdirSync(join(root, 'plugin/skills'), { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name);

// The frontmatter is the whole contract with both harnesses: Claude matches on `description`
// and Codex lists the directory. An extra key is ignored silently, and a `name` that drifts
// from its directory makes the skill unaddressable by the name it advertises.
test('every skill is a directory with a SKILL.md carrying exactly name and description', () => {
  assert.ok(skills.length > 0, 'no skills found');
  for (const skill of skills) {
    const path = `plugin/skills/${skill}/SKILL.md`;
    assert.ok(existsSync(join(root, path)), `${skill} has no SKILL.md`);
    const [, frontmatter] = read(path).split(/^---$/m);
    assert.ok(frontmatter, `${path} has no YAML frontmatter`);
    const keys = frontmatter
      .split('\n')
      .map((line) => line.match(/^([A-Za-z_-]+):/))
      .filter(Boolean)
      .map((m) => m[1]);
    assert.deepEqual(keys.sort(), ['description', 'name'], `${path} frontmatter keys`);
    assert.equal(frontmatter.match(/^name: *(.+)$/m)[1].trim(), skill, `${path} name must match its directory`);
  }
});

// A description is the trigger, not a summary: the agent reads it to decide whether to fire.
// "Use when the user asks about …" is the form that works; a noun phrase describing the skill
// leaves the harness guessing.
test('every skill description opens with its trigger', () => {
  for (const skill of skills) {
    const description = read(`plugin/skills/${skill}/SKILL.md`).match(/^description: *["']?(.+)$/m)[1];
    assert.match(description, /^Use (when|WHENEVER|whenever)\b/, `plugin/skills/${skill}: description must open with "Use when"`);
  }
});

// The rules every skill shares live in one file, so one edit changes every skill. A skill that
// does not point at it answers without those rules, and a section copied back into a skill is
// a second copy that drifts.
test('every skill reads the shared rules, and no skill holds its own copy', () => {
  const shared = read('plugin/skills/cxm-shared-rules.md');
  const headings = shared.match(/^## .+$/gm);
  assert.ok(headings?.length, 'plugin/skills/cxm-shared-rules.md has no ## section');
  for (const skill of skills) {
    const text = read(`plugin/skills/${skill}/SKILL.md`);
    assert.ok(text.includes('../cxm-shared-rules.md'), `plugin/skills/${skill}: must tell the agent to read ../cxm-shared-rules.md`);
    for (const heading of headings) {
      assert.ok(!text.split('\n').includes(heading), `plugin/skills/${skill}: "${heading}" belongs in plugin/skills/cxm-shared-rules.md only`);
    }
  }
});

// Every backend host derives from the one base URL the user gives at setup, so a hostname
// written anywhere else is a second source of truth that staging and local development then
// disagree with. Two files may hold it: the deriver, and the default offered at the prompt.
test('the backend hostname lives in two files and nowhere else', () => {
  const allowed = new Set(['plugin/src/lib/urls.js', 'plugin/src/lib/prompt.js']);
  const offenders = tracked('*')
    .filter((p) => /^plugin\/(bin|src|skills|hooks|commands|scripts)\//.test(p))
    .filter((p) => !allowed.has(p))
    .filter((p) => /\bcloudexmachina\.(io|com)\b/.test(read(p)));
  assert.deepEqual(offenders, [], 'derive the host from config.baseUrl instead — plugin/src/lib/urls.js');
});

// `node --test` only parses the files a test imports. The hook scripts, the release tooling
// and any command nothing covers yet are reached by this and by nothing else, and a syntax
// error in one of them fails at a user's session start rather than here.
test('every tracked JavaScript file parses', () => {
  const files = tracked('*').filter((p) => /\.(js|mjs)$/.test(p));
  assert.ok(files.length > 10, 'expected to find the sources');
  const broken = files.filter((p) => spawnSync(process.execPath, ['--check', join(root, p)]).status !== 0);
  assert.deepEqual(broken, [], 'these files do not parse');
});

// Neither harness is the primary one. The two plugin manifests are written by hand and read by
// different agents, so a field edited in one and forgotten in the other ships a version where
// Codex advertises the old description, or the old version, and nothing fails until a user sees
// it. The Claude manifest finds the skills by convention and the Codex manifest names the path;
// both must land on the same directory.
test('both harness manifests describe the same plugin', () => {
  const claude = JSON.parse(read('plugin/.claude-plugin/plugin.json'));
  const codex = JSON.parse(read('plugin/.codex-plugin/plugin.json'));
  for (const field of ['name', 'version', 'description', 'license']) {
    assert.equal(codex[field], claude[field], `.codex-plugin/plugin.json ${field} disagrees with the Claude manifest`);
  }
  assert.ok(codex.skills, '.codex-plugin/plugin.json must name the skills directory — Codex does not discover it');
  assert.equal(
    resolve(root, 'plugin', codex.skills),
    resolve(root, 'plugin/skills'),
    'Codex must be pointed at the same skills/ directory the Claude plugin root exposes',
  );
});

// Add a name with: node -e "console.log(require('crypto').createHash('sha256').update('<word>').digest('hex').slice(0,16))"
const hash = (word) => createHash('sha256').update(word).digest('hex').slice(0, 16);
const words = (text) => text.toLowerCase().match(/[a-z0-9_]+/g) ?? [];
const INTERNAL_NAMES = new Set([
  '253f7ea627b61fd6', 'ef4008aa30372b67', '279aab5e32373811', '084328c53a9de563', '1f6bc2d1c36c2733', '5b695e56fb243ca6',
  '36c0c6b32a5cdcbe', 'f3ebc350c88c05e1', 'b612467da0474aef', 'd6bed788702b9a65', '6aee0e678a168eea', '6366233f6ef38437',
]);
// Prefixes of internal cube names, hashed without the trailing underscore.
const INTERNAL_DATASET_PREFIXES = new Set(['084328c53a9de563', '64855c96d1f465cf', '8fb611669b2d6664']);

test('no internal technology name reaches shipped text', () => {
  const offenders = tracked('*')
    .filter((p) => /^(plugin|docs)\//.test(p) || /^[A-Z]+\.md$/.test(p))
    .filter((p) => words(read(p)).some((w) => INTERNAL_NAMES.has(hash(w))));
  assert.deepEqual(offenders, [], 'name the capability, not the service behind it — see plugin/src/AGENTS.md');
});

// Datasets are the views the platform publishes; a cube name with an internal part leaks internal tech.
test('no tracked file names an internal dataset', () => {
  const offenders = tracked('*')
    .filter((p) => /\.(js|mjs|md|json)$/.test(p))
    .filter((p) => words(read(p)).some((w) => w.includes('_') && w.split('_').some((part) => INTERNAL_DATASET_PREFIXES.has(hash(part)))));
  assert.deepEqual(offenders, [], 'query the dataset by its published name (cxm analytics schema), not the cube behind it');
});

// The platform removed these three names, so a query that sends one gets no rows, only an error.
test('no shipped text names a dataset or a field that the asset rename removed', () => {
  const offenders = tracked('*')
    .filter((p) => /^plugin\/(bin|src|skills|hooks|commands)\//.test(p))
    .filter((p) => words(read(p)).some((w) => w === 'resource_map' || w === 'resource_id') || /\bopportunities\.resource_type\b/.test(read(p)));
  assert.deepEqual(offenders, [], 'send asset_map, asset_id and opportunities.asset_type');
});

// The Node floor is declared twice — plugin/package.json "engines" and the startup guard — and they must
// agree, or the guard waves through a version the code cannot run, or blocks one it can.
test('the Node guard threshold matches package.json engines', () => {
  const floor = JSON.parse(read('plugin/package.json')).engines.node.match(/(\d+)/)[1];
  const guard = read('plugin/src/lib/node-guard.js').match(/MIN_MAJOR\s*=\s*(\d+)/)[1];
  assert.equal(guard, floor, 'plugin/src/lib/node-guard.js MIN_MAJOR must equal plugin/package.json engines.node');
});

// Two rules that disagree make an agent obey the one it reads first. The phrases are the old rule.
test('the repository states one rule for the API and the MCP', () => {
  const flat = (p) => read(p).replace(/\s+/g, ' ').toLowerCase();
  const oldRule = ['why-cli-not-mcp', 'not an MCP server', 'Do not add an MCP server', 'future MCP wrapper', 'do NOT use MCP'];
  for (const path of tracked('*.md').filter((p) => p !== 'CHANGELOG.md')) {
    for (const phrase of oldRule) assert.ok(!flat(path).includes(phrase.toLowerCase()), `${path} holds "${phrase}"`);
  }
  const agents = flat('AGENTS.md');
  const durable = agents.slice(agents.lastIndexOf('bmad:context'));
  assert.ok(durable.includes('docs/api-and-mcp.md'), 'AGENTS.md must name docs/api-and-mcp.md after the last bmad:context marker');
  for (const [path, text] of [['AGENTS.md', durable], ['docs/api-and-mcp.md', flat('docs/api-and-mcp.md')]]) {
    assert.match(text, /deterministic[^.]*\bapi\b/, `${path}: a deterministic operation uses the API`);
    assert.match(text, /needs thinking[^.]*\bmcp\b/, `${path}: an operation that needs thinking uses the MCP`);
  }
});

// plugin/ is both what the marketplace installs and the npm package root. An entry of plugin/
// that `files` omits ships to marketplace installs and not to `npx` users, so the two differ.
test('plugin/package.json files lists every entry of the plugin directory', () => {
  const { files } = JSON.parse(read('plugin/package.json'));
  const npmAlwaysShips = new Set(['package.json', 'LICENSE']);
  const entries = [...new Set(tracked('plugin').map((p) => p.split('/')[1]))].filter((e) => !npmAlwaysShips.has(e));
  assert.deepEqual([...files].sort(), entries.sort(), 'plugin/package.json "files" must match the entries of plugin/');
});

// The marketplace installs plugin/ only, so the plugin carries its own copy of the license.
test('the plugin carries the repository license unchanged', () => {
  assert.equal(read('plugin/LICENSE'), read('LICENSE'), 'copy LICENSE to plugin/LICENSE');
});

test('the cxm-connect-aws skill keeps Terraform state out of the commit it suggests', () => {
  const skill = read('plugin/skills/cxm-connect-aws/SKILL.md');
  assert.match(skill, /\*\.tfstate/);
  assert.doesNotMatch(skill, /git add <IaC folder>\/cxm\s*&&/);
});

test('github-actions-run-evidence', () => {
  const reference = read('plugin/skills/cxm-github-actions.md');
  assert.match(reference, /same head and equivalent check coverage/);
  assert.match(reference, /different heads of the same pull request/);
  assert.match(reference, /supplied operations export/);
  assert.match(reference, /unverified trend/);
  assert.match(reference, /elapsed after the replacement arrives/);
});

test('github-actions-affected-check-gate', () => {
  const reference = read('plugin/skills/cxm-github-actions.md');
  const waste = read('plugin/skills/cxm-waste/SKILL.md');
  assert.match(waste, /affected CI checks/);
  assert.match(reference, /explicit empty expected set/);
  assert.match(reference, /unexpected skip/);
  assert.match(reference, /merge_group/);
  assert.match(reference, /incomplete diff/);
});

test('github-actions-rounding-estimate', () => {
  const reference = read('plugin/skills/cxm-github-actions.md');
  const row = reference.split('\n').find((line) => line.startsWith('| `github_actions_short_job_rounding` |'));
  assert.match(row, /Only the billed minutes that a modelled merge removes/);
  assert.match(row, /merges short jobs of one run/);
  assert.match(row, /same commit, event, runner SKU and runner labels/);
  assert.match(row, /full run times/);
  assert.doesNotMatch(reference, /all rounding waste/);
});

test('github-actions-merge-run-time', () => {
  const reference = read('plugin/skills/cxm-github-actions.md');
  assert.match(reference, /run time of the merged job in each past run/);
  assert.match(reference, /provider run and job records, or from the supplied operations export/);
  assert.match(reference, /Group the jobs by repository, workflow, run ID and attempt/);
  assert.match(reference, /repository, head commit and event/);
  assert.match(reference, /pair each attempt once/);
  assert.match(reference, /run times of the jobs on the same runner SKU and runner labels\. Include any setup/);
  assert.match(reference, /median of this sum with its spread/);
  assert.match(reference, /count or the share of runs where the sum bills one more minute/);
  assert.match(reference, /In each run, round each job run time/);
  assert.match(reference, /Never price the merge from the median/);
  assert.match(reference, /one more minute, or more,/);
  assert.match(reference, /Subtract the minutes that the merge adds/);
  assert.match(reference, /partial rerun repeats the whole merged job/);
  assert.match(reference, /a run is one attempt of one run ID/);
  assert.match(reference, /treat each paired set of attempts as one run/);
  assert.match(reference, /use the longest measured run time of that job, and say so/);
  assert.match(reference, /a copy of each job that did not rerun/);
  assert.match(reference, /A copy starts before its attempt starts/);
  assert.match(reference, /For a copied job, use the run time of the copy/);
  assert.match(reference, /Leave out each run in which none of those jobs ran/);
  assert.match(reference, /An attempt with no partner is a run of its own/);
  assert.match(reference, /Use only the jobs that ran in that run/);
  assert.match(reference, /Price only the minutes that remain after this subtraction/);
});

test('github-actions-merge-unmeasured', () => {
  const reference = read('plugin/skills/cxm-github-actions.md');
  assert.match(reference, /neither source, name the records that you need\. Leave the saving of the merge unmeasured/);
});

test('github-actions-merge-size', () => {
  const reference = read('plugin/skills/cxm-github-actions.md');
  assert.match(reference, /near one minute or another whole-minute boundary, merge no more jobs than the saving needs/);
});

test('github-actions-merge-required-checks', () => {
  const reference = read('plugin/skills/cxm-github-actions.md');
  assert.match(reference, /Keep the set of checks that block a merge/);
  assert.match(reference, /state each change to that set and ask the user to accept it/);
});

test('github-actions-merge-estimate-not-saving', () => {
  const reference = read('plugin/skills/cxm-github-actions.md');
  assert.match(reference, /Never give the estimate of a finding as the saving of a plan that differs from the modelled merge/);
  assert.match(reference, /does not state which jobs the model merges, treat your plan as different/);
});
