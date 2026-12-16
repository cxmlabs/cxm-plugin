// `npx @cloudexmachina/cxm install`: one command that installs the plugin into every coding agent
// it finds, then signs in. It runs each agent's own plugin commands, the ones the README lists. The one
// agent file it edits is the `autoUpdate` key of the CXM marketplace entry in Claude Code's user
// settings, which no command sets, and only when the user agrees.
import { spawnSync } from 'node:child_process';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SHIM = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'install-cxm-shim.sh');
import { createInterface } from 'node:readline/promises';
import { saveConfig, loadConfig, requireSession } from '../lib/config.js';
import { orgApi } from '../lib/http.js';
import { pluginVersion } from '../lib/client.js';
import { codexPin, enableClaudeAutoUpdate, MARKETPLACE, PLUGIN, SOURCE } from '../lib/update.js';
import { login } from './login.js';

// Per agent: add the marketplace (fails harmlessly when it is there), refresh it from git, install
// the plugin, then upgrade it: `install` keeps an installed copy, so a re-run needs `upgrade` to move
// to the new version. Codex has no upgrade command: its `add` takes the refreshed marketplace.
export const AGENTS = {
  claude: {
    label: 'Claude Code',
    upgradeHint: 'claude update',
    add: ['claude', 'plugin', 'marketplace', 'add', SOURCE.url],
    refresh: ['claude', 'plugin', 'marketplace', 'update', MARKETPLACE],
    install: ['claude', 'plugin', 'install', PLUGIN],
    upgrade: ['claude', 'plugin', 'update', PLUGIN],
    connect: ['claude', '/cxm-agent-plugin:connect'],
  },
  codex: {
    label: 'Codex',
    upgradeHint: 'npm install -g @openai/codex@latest, or brew upgrade codex',
    // Pinned to this installer's release tag; a re-run moves an older pin to it.
    reset: codexPin(pluginVersion())[0],
    add: codexPin(pluginVersion())[1],
    refresh: ['codex', 'plugin', 'marketplace', 'upgrade', MARKETPLACE],
    install: ['codex', 'plugin', 'add', PLUGIN],
    connect: ['codex', 'Use the cxm-connect skill to connect my cloud to CloudExMachina.'],
  },
};

function flag(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

// The agents to install into, narrowed by --agent: `ready` ones support plugins; `outdated` ones are on
// PATH but too old to have a `plugin` command, so they are skipped with the command that updates them.
export function chooseAgents(argv, status) {
  const only = flag(argv, '--agent');
  if (only && !AGENTS[only]) throw new Error(`Unknown agent "${only}". Use: ${Object.keys(AGENTS).join(', ')}`);
  const wanted = only ? [only] : Object.keys(AGENTS);
  const found = Object.fromEntries(wanted.map((a) => [a, status(a)]));
  return { ready: wanted.filter((a) => found[a] === 'ready'), outdated: wanted.filter((a) => found[a] === 'outdated') };
}

// npx puts the current project's node_modules/.bin first on PATH, and an agent found there is a
// project's pinned copy, maybe one too old for plugins, not the one the user runs.
const agentPath = (path = '') => path.split(delimiter).filter((dir) => !/[\\/]node_modules[\\/]\.bin[\\/]?$/.test(dir)).join(delimiter);

// Input never comes from the terminal: an agent with no `plugin` command reads the words as a prompt
// and opens a chat that waits for it.
export const spawnAgent = (cmd, { out = 'inherit', ...opts } = {}) =>
  spawnSync(cmd[0], cmd.slice(1), { env: { ...process.env, PATH: agentPath(process.env.PATH) }, encoding: 'utf8', ...opts, stdio: ['ignore', out, out] });

// Ready only when `plugin --help` offers marketplaces: an old agent prints its general help and exits 0.
export function agentStatus(bin, spawn = spawnAgent) {
  if (spawn([bin, '--version'], { out: 'ignore' }).status !== 0) return 'missing';
  const help = spawn([bin, 'plugin', '--help'], { out: 'pipe', timeout: 15000 });
  if (help.error) throw new Error(`\`${bin} plugin --help\` did not finish: ${help.error.message}`);
  return help.status === 0 && /marketplace/.test(help.stdout) ? 'ready' : 'outdated';
}
// The agent session opened after sign-in is a chat, so unlike spawnAgent it gets the terminal's input.
export const launchAgent = (cmd) => spawnSync(cmd[0], cmd.slice(1), { env: { ...process.env, PATH: agentPath(process.env.PATH) }, stdio: 'inherit' }).status;
const show = (cmd) => cmd.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)).join(' ');

async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  // Ctrl-C closes the interface with no answer: null.
  const closed = new Promise((resolve) => rl.once('close', () => resolve(null)));
  const answer = await Promise.race([rl.question(question).catch(() => null), closed]);
  rl.close();
  return answer;
}

async function confirm(question) {
  const answer = ((await ask(question)) ?? 'n').trim().toLowerCase();
  return answer === '' || answer === 'y' || answer === 'yes';
}

export async function install(argv, {
  run = (cmd) => spawnAgent(cmd).status,
  status = agentStatus,
  signInWith = login,
  launch = launchAgent,
  prompt = ask,
  clouds = async () => orgApi(await requireSession(), 'GET', '/datasources/'),
  terminal = Boolean(process.stdin.isTTY && process.stdout.isTTY),
} = {}) {
  const { ready: agents, outdated } = chooseAgents(argv, status);
  for (const a of outdated) console.log(`${AGENTS[a].label} is too old for plugins: skipped. Update it (${AGENTS[a].upgradeHint}), then run this again.`);
  if (!agents.length) {
    throw new Error('No coding agent with plugin support found on PATH (Claude Code: `claude`, Codex: `codex`). Install or update one, then run this again.');
  }

  console.log('CloudExMachina will be installed into:\n');
  for (const a of agents) {
    const { label, reset, add, refresh, install: installCmd, upgrade } = AGENTS[a];
    console.log(`  ${label}:`);
    for (const cmd of [reset, add, refresh, installCmd, upgrade].filter(Boolean)) console.log(`    ${show(cmd)}`);
  }
  const signIn = !argv.includes('--no-login');
  if (signIn) console.log('\nThen it opens your browser to sign in to CloudExMachina.');
  const asking = !argv.includes('--yes') && process.stdin.isTTY;
  if (asking && !(await confirm('\nContinue? [Y/n] '))) {
    console.log('Nothing changed.');
    return;
  }
  // Claude Code updates the plugin during a session and loads it at the next; Codex is refreshed at a session start.
  const autoUpdate = !argv.includes('--no-auto-update') && (!asking || (await confirm('Keep CloudExMachina up to date automatically? [Y/n] ')));

  // One agent failing does not stop the others or the sign-in; the failures are reported at the end.
  const failures = [];
  const installed = [];
  for (const a of agents) {
    const { label, reset, add, refresh, install: installCmd, upgrade } = AGENTS[a];
    console.log(`\n${label}`);
    if (reset) run(reset);
    run(add);
    if (run(refresh) !== 0) failures.push(`${label}: could not add or refresh the ${MARKETPLACE} marketplace.`);
    else if (run(installCmd) !== 0) failures.push(`${label}: could not install ${PLUGIN}.`);
    else {
      installed.push(a);
      if (upgrade && run(upgrade) !== 0) failures.push(`${label}: could not update ${PLUGIN} to the latest version.`);
    }
  }
  if (failures.length === agents.length) throw new Error(failures.join('\n'));
  // The launcher runs the newest copy, so cxm runs the version just installed without a new session.
  run(['sh', SHIM]);
  saveConfig({ ...(loadConfig() ?? {}), autoUpdate });
  if (autoUpdate && installed.includes('claude')) {
    // A settings file Claude Code cannot read back as JSON is left as it is.
    try {
      enableClaudeAutoUpdate();
    } catch (err) {
      failures.push(`Claude Code: could not turn on auto-update (${err.message}). Turn it on in /plugin → Marketplaces → ${MARKETPLACE}.`);
    }
  }
  console.log(autoUpdate ? '\nAuto-update is on.' : '\nAuto-update is off. Update later with: npx @cloudexmachina/cxm@latest install');

  let signedIn = false;
  if (signIn) {
    console.log('');
    const url = flag(argv, '--url');
    try {
      await signInWith(url ? ['--url', url] : []);
      signedIn = true;
    } catch (err) {
      failures.push(`Sign-in failed (${err.message}). Run: cxm login`);
    }
  }
  const agent = installed[0];
  const offer = agent && signedIn && !failures.length && terminal && !argv.includes('--yes');
  // Only an organization with no cloud gets the hand-off; a failed lookup only prints the command.
  if (offer && (await clouds().then((list) => !list.some((d) => d.status === 'active'), () => false))) {
    console.log(`\nNext: connect your cloud, from this folder. The connect command asks a few questions, proposes what to connect and writes the code. Nothing runs without your yes.`);
    const answer = await prompt(`Press Enter to open ${AGENTS[agent].label} on the connect command (n or Ctrl-C: do it later). `);
    if (answer === null || ['n', 'no'].includes(answer.trim().toLowerCase())) {
      console.log(`\nNext: connect your cloud. Run: ${installed.map((a) => show(AGENTS[a].connect)).join('  or  ')}`);
    } else launch(AGENTS[agent].connect);
  } else if (agent) {
    console.log(`\nNext: connect your cloud. Run: ${installed.map((a) => show(AGENTS[a].connect)).join('  or  ')}`);
  }
  if (failures.length) throw new Error(`Installed, except:\n${failures.join('\n')}`);
  console.log('\nDone. Open a new agent session and ask: "What are my biggest cloud cost drivers?"');
}
