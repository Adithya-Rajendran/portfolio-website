// QA pass ordering, coverage, result reports and site isolation tests.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { SITE } from '../../src/pages/site/paths.ts';
import { checkAssets, reportPath } from '../../tools/ci/qa-assets.mjs';
import Results, { audit, prefetchPaths } from './reporter.mjs';
import { exclusions, execute, firstCoverage, plan, reportOnly, reviews, target, telemetry } from './suite.mjs';

function temporary(t) {
  const path = mkdtempSync(join(tmpdir(), 'arcadia-qa-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

function cases() {
  const tests = [];
  for (const project of ['desktop', 'phone', 'reduced', 'smoke-firefox', 'smoke-webkit']) {
    for (let i = 0; i < (project.startsWith('smoke-') ? 6 : 15); i++) {
      const file = i < 6 ? 'holograms.spec.ts' : 'pagelayer.spec.ts';
      tests.push({ project, file, id: project + '-' + i, attempts: 1, status: 'passed' });
    }
  }
  return tests;
}

test('the same two files run first with no retries, including in the shorter CI tier', () => {
  const [first] = plan(['--first']);
  assert.deepEqual(first.args, ['pagelayer.spec.ts', 'holograms.spec.ts', '--workers=2', '--retries=0', '--forbid-only']);
  assert.deepEqual(plan([])[0], first);
  assert.deepEqual(plan([], '@engines')[0], first);
  assert.deepEqual(plan(['--workers=8'])[0], first);
  assert.throws(() => plan(['--first', '--grep', 'partial']), /all 57/);
  assert.throws(() => plan(['--first', '--retries=1']), /all 57/);
});

test('30 hologram and 27 page checks must pass once in the correct projects', () => {
  const all = cases();
  assert.equal(firstCoverage(all), true);
  assert.equal(firstCoverage(all.slice(1)), false);
  assert.equal(firstCoverage([...all, ...all]), false);
  for (const edit of [{ attempts: 2 }, { status: 'skipped' }, { status: 'failed' }, { status: 'missing' },
    { project: 'phone' }, { file: 'pagelayer.spec.ts' }, { id: all[1].id }]) {
    assert.equal(firstCoverage([{ ...all[0], ...edit }, ...all.slice(1)]), false);
  }
});

test('a first pass failure stops before the remaining browser projects', () => {
  const seen = [];
  assert.equal(execute(plan([]), ({ name }) => { seen.push(name); return 2; }), 2);
  assert.deepEqual(seen, ['first']);
});

test('the remaining phases keep the first failure and collect the other results', () => {
  const seen = [];
  assert.equal(execute(plan([]), ({ name }) => { seen.push(name); return name === 'engines' ? 3 : 0; }), 3);
  assert.deepEqual(seen, ['first', 'parallel', 'engines', 'timing']);
  const [, parallel, engines, timing] = plan([]);
  assert.ok(parallel.args.includes('@timing|@engines'));
  assert.ok(engines.args.includes('--workers=1'));
  assert.ok(timing.args.includes('--workers=1'));
  assert.deepEqual(plan([], '@engines').map((pass) => pass.name), ['first', 'parallel', 'timing']);
});

test('first-pass files occur once and the three local-only specs stay local', () => {
  assert.deepEqual(exclusions('first', false), []);
  assert.deepEqual(exclusions('remaining', false), ['**/pagelayer.spec.ts', '**/holograms.spec.ts']);
  const local = ['**/devgate.spec.ts', '**/hostile.spec.ts', '**/plaincheck.spec.ts'];
  assert.deepEqual(exclusions('selected', true), local);
  assert.deepEqual(exclusions('remaining', true), [...exclusions('remaining', false), ...local]);
});

test('discovery and focused tests do not start the full run or ignore the requested file', () => {
  assert.deepEqual(plan(['--list']).map((pass) => pass.phase), ['selected']);
  assert.deepEqual(plan(['--project', 'phone', 'pagelayer.spec.ts']).map((pass) => pass.phase), ['selected', 'selected', 'selected']);
  assert.deepEqual(plan(['--grep', 'reader'], '@engines')[0].args, ['--grep-invert', '@engines', '--grep', 'reader']);
  assert.deepEqual(plan(['--grep-invert=@timing'], '@engines')[0].args, ['--grep-invert=@timing']);
});

test('the live target accepts an HTTPS origin only', () => {
  assert.equal(target(SITE), new URL(SITE).origin);
  const user = new URL(SITE);
  user.username = 'user';
  for (const input of [user.href, SITE.replace('https:', 'http:'), SITE + '/nested', SITE + '?x=1', SITE + '#x', ''])
    assert.throws(() => target(input));
});

test('report-only policy messages stay distinct from enforced script errors', () => {
  const report = 'Content-Security-Policy: (Report-Only policy) The page would block a script';
  assert.equal(reportOnly(report), true);
  assert.equal(reportOnly('[JavaScript Error: "' + report + '"]'), true);
  assert.equal(reportOnly('[Report Only] Refused to load a script'), true);
  assert.equal(reportOnly('Content-Security-Policy: The page blocked a script'), false);
  assert.equal(reportOnly('[JavaScript Error: "Content-Security-Policy: The page blocked a script"]'), false);
  assert.equal(reportOnly('Application error: ' + report), false);
});

test('only the external beacon and policy report endpoint count as telemetry', () => {
  const origin = new URL(SITE).origin;
  const remote = new URL(SITE);
  remote.port = '8443';
  for (const path of ['/beacon.min.js', '/beacon.min.js/v', '/cdn-cgi/script_monitor/report']) {
    assert.equal(telemetry(new URL(path, remote), origin), true);
    assert.equal(telemetry(new URL(path, origin), origin), false);
    assert.equal(telemetry(new URL(path, remote)), false);
  }
  for (const path of ['/app/index.js', '/beacon.min.js.map', '/cdn-cgi/script_monitor/other'])
    assert.equal(telemetry(new URL(path, remote), origin), false);
});

test('a prefetch error gets one ordinary request per path on the same site', () => {
  const origin = new URL(SITE).origin;
  const reports = (...details) => [{ cases: details.map((detail) => ({ notes: [{ kind: 'prefetch-503', detail }] })) }];
  assert.deepEqual(prefetchPaths(reports('/station/', '/', '/station/'), origin), ['/', '/station/']);
  assert.deepEqual(prefetchPaths([{ cases: [{ notes: [{ kind: 'telemetry' }] }] }], origin), []);
  const external = new URL(SITE);
  external.port = '8443';
  for (const path of [external.href, '/?x=1', '/station/#item', 'relative'])
    assert.throws(() => prefetchPaths(reports(path), origin));
});

test('the first report fails an incomplete run even if the runner said it passed', async (t) => {
  const dir = temporary(t);
  const reporter = new Results();
  const before = process.env.ARCADIA_QA_PASS;
  t.after(() => {
    if (before === undefined) delete process.env.ARCADIA_QA_PASS;
    else process.env.ARCADIA_QA_PASS = before;
  });
  process.env.ARCADIA_QA_PASS = 'first';
  const tests = cases().map(({ id, file, project }) => ({
    id, location: { file, line: 2 }, parent: { project: () => ({ name: project }) },
    annotations: [], results: [{ status: 'passed' }],
  }));
  reporter.onBegin({ projects: [{ outputDir: dir }] }, { allTests: () => tests });
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  assert.equal(await reporter.onEnd({ status: 'passed' }), undefined);
  tests[0].results.unshift({ status: 'failed' });
  assert.deepEqual(await reporter.onEnd({ status: 'passed' }), { status: 'failed' });
  const saved = JSON.parse(readFileSync(join(dir, 'qa-results.json'), 'utf8'));
  assert.equal(saved.passed, 56);
  assert.equal(saved.repeats, 1);
  assert.equal(saved.unexpected, 1);
  assert.equal(saved.status, 'failed');
});

test('discovery must match every case in the reports once across all passes', () => {
  const entries = cases();
  const ids = entries.map(({ id }) => id);
  const report = (cases) => ({ cases, passed: cases.length, skipped: 0, unexpected: 0, repeats: 0 });
  const counts = audit(ids, [report(entries.slice(0, 6)), report(entries.slice(6))]);
  assert.equal(counts.complete, true);
  assert.equal(counts.passed, 57);
  const mismatch = audit(ids, [report(entries.slice(1)), report([entries[1], { id: 'extra' }])]);
  assert.equal(mismatch.complete, false);
  assert.deepEqual(mismatch.duplicate, [ids[1]]);
  assert.deepEqual(mismatch.missing, [ids[0]]);
  assert.deepEqual(mismatch.extra, ['extra']);
});

test('the combined report verifies discovery against all four on-disk reports', async (t) => {
  const dir = temporary(t);
  const before = process.env.ARCADIA_QA_PASS;
  t.after(() => {
    if (before === undefined) delete process.env.ARCADIA_QA_PASS;
    else process.env.ARCADIA_QA_PASS = before;
  });
  const ids = [];
  for (const { name } of plan([])) {
    mkdirSync(join(dir, name));
    const cases = [{ id: name }];
    const phase = { status: 'passed', target: 'local', cases, passed: 1, skipped: 0, unexpected: 0, repeats: 0 };
    writeFileSync(join(dir, name, 'qa-results.json'), JSON.stringify(phase));
    ids.push(...cases);
  }
  process.env.ARCADIA_QA_PASS = 'summary';
  const reporter = new Results();
  reporter.onBegin({ projects: [{ outputDir: join(dir, 'summary') }] }, { allTests: () => ids });
  t.mock.method(console, 'log', () => {});
  assert.equal(await reporter.onEnd({ status: 'passed' }), undefined);
  const read = () => JSON.parse(readFileSync(join(dir, 'qa-summary.json'), 'utf8'));
  assert.equal(read().passed, 4);
  ids.push({ id: 'unreported' });
  assert.deepEqual(await reporter.onEnd({ status: 'passed' }), { status: 'failed' });
  assert.deepEqual(read().missing, ['unreported']);
});

test('full review includes the interface and both complete preset rotations', () => {
  assert.equal(reviews(false).length, 2);
  const [, quick, ui, desktop, phone] = reviews(true);
  assert.ok(quick.includes('--quick'));
  assert.ok(ui.includes('--all-sizes'));
  for (const turn of [desktop, phone]) assert.ok(turn.includes('--presets') && turn.includes('--rotation'));
  assert.ok(phone.includes('phone'));
});

test('the browser reports cannot enter the build or its source files', () => {
  const root = resolve(import.meta.dirname, '../..');
  for (const file of ['dist/run', 'public/reports', 'test-results/../dist/sub', '.'])
    assert.throws(() => reportPath(join(root, file)), /outside/);
  const valid = join(root, 'test-results', 'live', 'first');
  assert.equal(reportPath(valid), valid);
});

test('the deployment check rejects tools, reports and a bundled browser fixture', (t) => {
  const dir = temporary(t);
  assert.throws(() => checkAssets(dir), /Build the site/);
  writeFileSync(join(dir, 'index.html'), '<main></main>');
  assert.equal(checkAssets(dir), 1);
  for (const name of ['.qa360', 'tests', 'tools', 'test-results', 'playwright-report']) {
    mkdirSync(join(dir, name));
    assert.throws(() => checkAssets(dir), /Unexpected QA/);
    rmSync(join(dir, name), { recursive: true });
  }
  writeFileSync(join(dir, 'qa-summary.json'), '{}');
  assert.throws(() => checkAssets(dir), /Unexpected QA/);
  rmSync(join(dir, 'qa-summary.json'));
  writeFileSync(join(dir, 'app.js'), 'window.__qaGeometry = {}');
  assert.throws(() => checkAssets(dir), /Unexpected QA/);
});
