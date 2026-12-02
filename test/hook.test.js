import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bin = join(root, 'bin', 'cxm.js');

function runHook(name, payload) {
  return spawnSync(process.execPath, [bin, 'hook', name], { input: JSON.stringify(payload), encoding: 'utf8' });
}

test('Codex apply_patch Terraform edit emits the same cost context', () => {
  const result = runHook('iac-cost', {
    tool_input: {
      command: '*** Begin Patch\n*** Update File: main.tf\n@@\n resource "aws_instance" "web" {\n+  instance_type = "m5.large"\n }\n*** End Patch',
    },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /m5\.large/);
  assert.match(result.stdout, /PostToolUse/);
});

test('Claude Edit payload continues to emit cost context', () => {
  const result = runHook('iac-cost', {
    tool_input: { file_path: 'main.tf', new_string: 'instance_type = "m5.large"\nregion = "eu-west-3"' },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /m5\.large/);
  assert.match(result.stdout, /eu-west-3/);
});

test('Codex apply_patch CloudFormation edit emits cost context', () => {
  const result = runHook('iac-cost', {
    tool_input: {
      command:
        '*** Begin Patch\n*** Add File: stack.yaml\n+AWSTemplateFormatVersion: "2010-09-09"\n+Resources:\n+  Web:\n+    Type: AWS::EC2::Instance\n+    Properties:\n+      InstanceType: c6i.xlarge\n*** End Patch',
    },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /c6i\.xlarge/);
  assert.match(result.stdout, /CloudFormation/);
});

test('irrelevant Codex patches stay silent and aws commands still nudge', () => {
  const patch = runHook('iac-cost', { tool_input: { command: '*** Begin Patch\n*** Update File: README.md\n+hello\n*** End Patch' } });
  assert.equal(patch.stdout, '');
  const aws = runHook('aws-cost', { tool_input: { command: 'aws ec2 run-instances --instance-type m5.large' } });
  assert.match(aws.stdout, /CloudExMachina/);
});

test('a non-IaC Claude edit stays silent', () => {
  const result = runHook('iac-cost', { tool_input: { file_path: 'src/app.js', new_string: 'const x = 1;' } });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
});

test('a session start prints nothing, exits 0, and refreshes the plugins only after the user agreed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cxm-hook-'));
  // No claude or codex on this PATH and an empty Claude config, so the refresh it starts finds nothing to run.
  const env = { ...process.env, CLAUDE_CODE_ENTRYPOINT: '', CLAUDE_CONFIG_DIR: dir, CODEX_HOME: dir, CXM_CONFIG_DIR: dir, CXM_TELEMETRY: '0', PATH: '/usr/bin:/bin' };
  const start = () => spawnSync(process.execPath, [bin, 'hook', 'session-start'], { encoding: 'utf8', env });
  let result = start();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.equal(existsSync(join(dir, 'credentials.json')), false, 'nothing is written without consent');
  writeFileSync(join(dir, 'credentials.json'), JSON.stringify({ autoUpdate: true }));
  result = start();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.ok(JSON.parse(readFileSync(join(dir, 'credentials.json'), 'utf8')).pluginsRefreshedAt, 'the refresh ran');
});

test('an interactive Claude Code session start carries the visuals instruction; a headless run, Codex, or rich_visuals off does not', async () => {
  const { VISUALS_INSTRUCTION } = await import('../src/lib/viz.js');
  const dir = mkdtempSync(join(tmpdir(), 'cxm-hook-'));
  const base = { ...process.env, CLAUDE_PLUGIN_OPTION_rich_visuals: '', CLAUDE_PLUGIN_OPTION_RICH_VISUALS: '', CLAUDE_PLUGIN_ROOT: dir, CLAUDE_CONFIG_DIR: dir, CODEX_HOME: dir, CXM_CONFIG_DIR: dir, CXM_TELEMETRY: '0', PATH: '/usr/bin:/bin' };
  const start = (env) => spawnSync(process.execPath, [bin, 'hook', 'session-start'], { encoding: 'utf8', env: { ...base, ...env } });
  for (const entrypoint of ['cli', 'claude-vscode']) {
    const result = start({ CLAUDE_CODE_ENTRYPOINT: entrypoint });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: VISUALS_INSTRUCTION } });
  }
  for (const env of [{ CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PLUGIN_ROOT: '' }, { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }, { CLAUDE_CODE_ENTRYPOINT: 'sdk-ts' }, { CLAUDE_CODE_ENTRYPOINT: 'mcp' }, { CLAUDE_CODE_ENTRYPOINT: '' }, { CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PLUGIN_OPTION_rich_visuals: 'false' }, { CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PLUGIN_OPTION_RICH_VISUALS: 'false' }]) {
    assert.equal(start(env).stdout, '', JSON.stringify(env));
  }
  assert.match(VISUALS_INSTRUCTION, /^CXM rich visuals are on/);
  assert.match(VISUALS_INSTRUCTION, /dataviz/);
  assert.match(VISUALS_INSTRUCTION, /HTML/);
});

test('commitment-nudge prints once per session and stays silent for subagents, unsafe ids, empty input and non-reserved text', () => {
  const script = join(root, 'scripts', 'commitment-nudge.sh');
  const tmp = mkdtempSync(join(tmpdir(), 'cxm-nudge-'));
  const run = (input) => spawnSync('sh', [script], { input, encoding: 'utf8', env: { ...process.env, TMPDIR: tmp } });
  const code = 'resource "aws_elasticache_reserved_cache_node" "x" {}';
  const payload = (session, extra = '', text = code) => `{"session_id":"${session}",${extra}"tool_input":{"new_string":"${text.replaceAll('"', '\\"')}"}}`;
  const first = run(payload('s1'));
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.stdout.trim().split('\n').length, 1);
  assert.equal(JSON.parse(first.stdout).hookSpecificOutput.hookEventName, 'PostToolUse');
  const again = run(payload('s1'));
  assert.equal(again.status, 0, again.stderr);
  assert.equal(again.stdout, '');
  assert.equal(run(payload('s2', '"agent_id":"a1",')).stdout, '');
  mkdirSync(join(tmp, 'cxm-commitments-a'));
  assert.equal(run(payload('a/../pwn')).stdout, '');
  assert.equal(existsSync(join(tmp, 'pwn')), false);
  assert.equal(run('').stdout, '');
  assert.equal(run(payload('s3', '', 'reserve(n)')).stdout, '');
  assert.equal(run(payload('s4', '', 'reserved_concurrent_executions = 5')).stdout, '');
});
