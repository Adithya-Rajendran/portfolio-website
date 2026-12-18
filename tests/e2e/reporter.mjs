// Per-pass results, first-attempt counts and first-pass validation.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { firstCoverage, live, plan } from './suite.mjs';

export function audit(expected, reports) {
  const ids = new Set(expected);
  const seen = new Set();
  const duplicate = [], extra = [];
  const counts = { passed: 0, skipped: 0, unexpected: 0, repeats: 0 };
  for (const report of reports) {
    for (const key of Object.keys(counts)) counts[key] += report[key];
    for (const { id } of report.cases) {
      if (seen.has(id)) duplicate.push(id);
      if (!ids.has(id)) extra.push(id);
      seen.add(id);
    }
  }
  const missing = expected.filter((id) => !seen.has(id));
  const complete = ids.size === expected.length && !duplicate.length && !extra.length && !missing.length;
  return { total: expected.length, ...counts, missing, extra, duplicate, complete };
}

export function prefetchPaths(reports, origin) {
  const paths = new Set();
  for (const report of reports) {
    for (const item of report.cases) {
      for (const { kind, detail } of item.notes) {
        if (kind !== 'prefetch-503') continue;
        const url = new URL(detail, origin);
        if (url.origin !== origin || url.pathname !== detail) throw new Error('Invalid prefetch path');
        paths.add(detail);
      }
    }
  }
  return [...paths].sort();
}

async function checkPrefetch(reports) {
  const baseURL = process.env.ORIGIN;
  const paths = prefetchPaths(reports, baseURL);
  if (!paths.length) return [];
  const { request } = await import('playwright');
  const context = await request.newContext({ baseURL });
  const results = [];
  try {
    for (const path of paths) {
      const response = await context.get(path, { maxRedirects: 0, timeout: 15_000 });
      results.push({ path, status: response.status() });
      await response.dispose();
    }
  } finally {
    await context.dispose();
  }
  console.log('Normal requests after prefetch errors: ' + results.filter((r) => r.status === 200).length + '/' + paths.length + ' OK');
  return results;
}

async function writeSummary(dir, tests) {
  const target = live ? 'live' : 'local';
  const reports = plan([]).map(({ name }) => JSON.parse(readFileSync(join(dir, name, 'qa-results.json'), 'utf8')));
  const counts = audit(tests.map(({ id }) => id), reports);
  const prefetch = live ? await checkPrefetch(reports) : [];
  const passed = counts.complete && prefetch.every((r) => r.status === 200) && reports.every((r) => r.target === target && r.status === 'passed');
  const data = { target, ...counts, prefetch, status: passed ? 'passed' : 'failed' };
  writeFileSync(join(dir, 'qa-summary.json'), JSON.stringify(data, null, 2) + '\n');
  console.log(target + ' / ' + counts.total + ' browser cases: ' + counts.passed + ' passed, ' + counts.skipped + ' skipped, ' +
    counts.missing.length + ' missing, ' + counts.extra.length + ' extra, ' + counts.duplicate.length + ' duplicated');
  if (!passed) return { status: 'failed' };
}

export default class Results {
  printsToStdio() { return true; }

  onBegin(config, suite) {
    const pass = process.env.ARCADIA_QA_PASS;
    if (!pass || (process.argv.includes('--list') && pass !== 'summary')) return;
    this.suite = suite;
    this.dir = config.projects[0].outputDir;
  }

  async onEnd(result) {
    if (!this.suite) return;
    const tests = this.suite.allTests();
    if (process.env.ARCADIA_QA_PASS === 'summary') {
      try { return await writeSummary(dirname(this.dir), tests); }
      catch (error) {
        console.error('Could not verify browser coverage:', error.message);
        return { status: 'failed' };
      }
    }
    const cases = tests.map((test) => ({
      id: test.id, project: test.parent.project().name, file: basename(test.location.file), line: test.location.line,
      status: test.results.at(-1)?.status ?? 'missing', first: test.results[0]?.status ?? 'missing', attempts: test.results.length,
      notes: test.annotations.filter((note) => note.type.startsWith('qa:')).map(({ type, description }) => ({ kind: type.slice(3), detail: description })),
    }));
    const phase = process.env.ARCADIA_QA_PASS;
    const actual = (status) => cases.filter((item) => item.first === status).length;
    const passed = actual('passed'), skipped = actual('skipped');
    const unexpected = cases.length - passed - skipped;
    const repeats = cases.filter((item) => item.attempts > 1).length;
    const complete = phase !== 'first' || firstCoverage(cases);
    const status = complete ? result.status : 'failed';
    mkdirSync(this.dir, { recursive: true });
    const summary = { target: live ? 'live' : 'local', phase, status, passed, skipped, unexpected, repeats, cases };
    writeFileSync(join(this.dir, 'qa-results.json'), JSON.stringify(summary, null, 2) + '\n');
    console.log(phase + ' / first attempts: ' + passed + ' passed, ' + skipped + ' skipped, ' + unexpected + ' other, ' + repeats + ' repeated');
    if (!complete) {
      console.error('The first pass requires 30 hologram and 27 page checks, each passing once across the five browser profiles.');
      return { status };
    }
  }
}
