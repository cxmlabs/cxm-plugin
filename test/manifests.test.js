import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));

test('every marketplace manifest carries the plugin/package.json version', () => {
  const { version } = read('plugin/package.json');
  assert.equal(read('plugin/.claude-plugin/plugin.json').version, version);
  assert.equal(read('plugin/.codex-plugin/plugin.json').version, version);
  const entry = read('.claude-plugin/marketplace.json').plugins.find((p) => p.name === 'cxm-agent-plugin');
  assert.equal(entry.version, version);
});

test('cxm --version prints the plugin/package.json version', () => {
  const bin = new URL('../plugin/bin/cxm.js', import.meta.url).pathname;
  const out = spawnSync(process.execPath, [bin, '--version'], { encoding: 'utf8' });
  assert.equal(out.status, 0);
  assert.equal(out.stdout.trim(), read('plugin/package.json').version);
});

test('the marketplace entry installs the plugin directory only', () => {
  const entry = read('.claude-plugin/marketplace.json').plugins.find((p) => p.name === 'cxm-agent-plugin');
  assert.equal(entry.source, './plugin');
});

test('hooks resolve the plugin root under either agent', () => {
  const commands = read('plugin/hooks/hooks.json').hooks.PostToolUse.flatMap((e) => e.hooks.map((h) => h.command));
  assert.ok(commands.length > 0);
  for (const command of commands) assert.match(command, /\$\{CLAUDE_PLUGIN_ROOT:-\$PLUGIN_ROOT\}/);
});
