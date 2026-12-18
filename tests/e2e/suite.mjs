// Browser passes, first-pass coverage and public profile selection.
export const firstFiles = ['pagelayer.spec.ts', 'holograms.spec.ts'];
export const localFiles = ['devgate.spec.ts', 'hostile.spec.ts', 'plaincheck.spec.ts'];
export const live = process.env.ARCADIA_QA_TARGET === 'live';

export function target(origin) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash)
    throw new Error('Use a public HTTPS origin without credentials, path, query or fragment');
  return url.origin;
}

export function reportOnly(text) {
  return /^(?:\[JavaScript Error: ["']?)?(?:Content-Security-Policy: \(Report-Only policy\)|\[Report Only\] Refused to )/.test(text);
}

export function telemetry(url, origin) {
  return !!origin && url.origin !== origin &&
    (/^\/beacon\.min\.js(?:\/|$)/.test(url.pathname) || url.pathname === '/cdn-cgi/script_monitor/report');
}

export function exclusions(phase, remote) {
  const files = [...(phase === 'remaining' ? firstFiles : []), ...(remote ? localFiles : [])];
  return files.map((name) => '**/' + name);
}

export function firstCoverage(cases) {
  if (cases.length !== 57 || new Set(cases.map(({ id }) => id)).size !== 57) return false;
  const counts = new Map();
  for (const { project, file, status, attempts } of cases) {
    if (status !== 'passed' || attempts !== 1) return false;
    const key = project + '/' + file;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const project of ['desktop', 'phone', 'reduced', 'smoke-firefox', 'smoke-webkit']) {
    if (counts.get(project + '/holograms.spec.ts') !== 6) return false;
    if (!project.startsWith('smoke-') && counts.get(project + '/pagelayer.spec.ts') !== 9) return false;
  }
  return counts.size === 8;
}

export function plan(input, skip = '') {
  const first = input.includes('--first');
  const args = input.filter((arg) => arg !== '--first');
  const without = skip ? ['--grep-invert', skip] : [];
  const pass = (name, flags, phase = 'remaining') => ({ name, args: flags, phase });
  if (first && args.some((arg) => arg !== '--list' && !arg.startsWith('--reporter=')))
    throw new Error('The first pass runs all 57 cases. Use test:e2e to select individual tests.');
  const gate = pass('first', [...firstFiles, '--workers=2', '--retries=0', '--forbid-only', ...(first ? args : [])], 'first');
  if (first) return [gate];
  const single = args.some((arg) => /^(?:-g|--(?:grep(?:-invert)?|list|help|debug|ui|shard|last-failed|only-changed|test-list|retries|repeat-each))(?:=|$)/.test(arg));
  const invert = args.some((arg) => /^--grep-invert(?:=|$)/.test(arg));
  if (single) return [pass('selected', [...(invert ? [] : without), ...args], 'selected')];
  const options = args.filter((arg, i) => !['--workers', '-j', '--reporter', '--timeout', '--output'].includes(args[i - 1]));
  const selected = options.some((arg) => !arg.startsWith('-') || /^--project(?:=|$)/.test(arg));
  const phase = selected ? 'selected' : 'remaining';
  const common = [...args, '--pass-with-no-tests'];
  const group = (name, tag) => skip.split('|').includes(tag) ? [] : [
    pass(name, [...common, '--grep', tag, ...without, '--workers=1'], phase),
  ];
  const workers = options.some((arg) => /^(?:--workers|-j)(?:=|$)/.test(arg)) ? [] : ['--workers=3'];
  return [
    ...(selected ? [] : [gate]),
    pass('parallel', [...common, ...workers, '--grep-invert', ['@timing', '@engines', skip].filter(Boolean).join('|')], phase),
    ...group('engines', '@engines'),
    ...group('timing', '@timing'),
  ];
}

export function reviews(full) {
  return [
    ['--test', 'tests/e2e/qa.test.mjs', 'tools/qa360/checks.test.mjs'],
    ['tools/qa360/run.mjs', '--quick'],
    ...(full ? [
      ['tools/qa360/run.mjs', '--interface', '--all-sizes'],
      ['tools/qa360/run.mjs', '--presets', '--rotation', '--gpu', 'high'],
      ['tools/qa360/run.mjs', '--presets', '--rotation', '--screen', 'phone', '--gpu', 'high'],
    ] : []),
  ];
}

export function execute(passes, run) {
  let failed = 0;
  for (const pass of passes) {
    const code = run(pass);
    if (code && pass.phase === 'first') return code;
    failed ||= code;
  }
  return failed;
}
