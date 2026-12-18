// Playwright entry points for the first pass, local suite and live suite.
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { reportPath } from '../../tools/ci/qa-assets.mjs';
import { SITE } from '../../src/pages/site/paths.ts';
import { execute, plan, reviews, target } from './suite.mjs';

const dir = import.meta.dirname;
const root = resolve(dir, '../..');
const cli = join(root, 'node_modules/@playwright/test/cli.js');
const config = join(dir, 'playwright.config.ts');
const reporter = join(dir, 'reporter.mjs');
const flags = process.argv.slice(2);
const qa = flags.includes('--qa');
const full = flags.includes('--full');
const input = flags.filter((flag) => flag !== '--qa' && flag !== '--full');
const remote = input.includes('--live');
if (full && (!qa || remote || input.includes('--first'))) throw new Error('Use pnpm qa --full for local visual checks.');
if (qa && input.some((flag) => !['--first', '--list', '--live'].includes(flag)))
  throw new Error('Use pnpm test:e2e to select individual tests.');
const origin = remote ? target(process.env.ORIGIN || SITE) : process.env.ORIGIN;
const profile = remote ? 'live' : 'local';

function run({ name, phase, args }) {
  const env = { ...process.env, ARCADIA_QA_TARGET: profile, ARCADIA_QA_PHASE: phase, ARCADIA_QA_PASS: name };
  if (origin) env.ORIGIN = origin;
  const output = env.PLAYWRIGHT_OUTPUT_DIR || join(root, 'test-results');
  const report = env.PLAYWRIGHT_HTML_REPORT || join(root, 'playwright-report');
  const parts = remote ? ['live', name] : [name];
  env.PLAYWRIGHT_OUTPUT_DIR = reportPath(join(output, ...parts));
  env.PLAYWRIGHT_HTML_REPORT = reportPath(join(report, ...parts));
  for (const [i, arg] of args.entries()) {
    if (arg === '--output') reportPath(args[i + 1]);
    if (arg.startsWith('--output=')) reportPath(arg.slice('--output='.length));
  }
  if (env.PLAYWRIGHT_JSON_OUTPUT_NAME && phase !== 'selected')
    env.PLAYWRIGHT_JSON_OUTPUT_NAME = join(env.PLAYWRIGHT_OUTPUT_DIR, 'playwright.json');
  if (!args.includes('--list')) {
    const index = args.findIndex((arg) => arg === '--reporter' || arg.startsWith('--reporter='));
    if (index !== -1) args[index + Number(args[index] === '--reporter')] += ',' + reporter;
  }
  console.log('QA ' + profile + ' / ' + name + (name === 'first' ? ' / 57 cases' : ''));
  const result = spawnSync(process.execPath, [cli, 'test', '-c', config, ...args], { cwd: root, env, stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  return result.status ?? 1;
}

const passes = plan(input.filter((arg) => arg !== '--live'), qa ? '' : process.env.E2E_SKIP);
process.exitCode = execute(passes, run);
const complete = qa && !input.includes('--first') && !input.includes('--list');
if (complete && !process.exitCode)
  process.exitCode = run({ name: 'summary', phase: 'selected', args: ['--list', '--reporter=' + reporter] });
if (complete && !remote && !process.exitCode) {
  for (const args of reviews(full)) {
    const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
    if (result.error) console.error(result.error.message);
    process.exitCode = result.status ?? 1;
    if (process.exitCode) break;
  }
}
