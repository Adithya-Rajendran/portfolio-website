// Golden test: every file that the page generator writes is the same as tools/site.py wrote, apart from whitespace and escaping
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { VIEW_FILE } from '../../app/components/article/types.ts';
import { ROOT } from './paths.ts';
import { canonicalFile, files, generate, tmp } from './testing.ts';

const TESTDATA = join(ROOT, 'tools', 'testdata');
const FIX = join(TESTDATA, 'site');
const FROZEN = join(TESTDATA, 'golden');
const SITE_PY = join(ROOT, 'tools', 'site.py');
const NASTY = 'Tom & Jerry: <b>"bold"</b> [brackets] \\ and \'quotes\'';
const OTHER = '---\ntitle: ' + JSON.stringify(NASTY) + '\ndescription: ' + JSON.stringify('Plain <angle> & "quoted"\nover two lines.')
  + '\npublished: 2026-03-01\ntags: ["a-tag", "b & c"]\n---\n'
  + 'Body with a [post link](/blog/every-construct/), [a project](/portfolio/homelab/) and <i>no html</i> & more.\n';

const base = tmp('golden-');
afterAll(() => rmSync(base, { recursive: true, force: true }));

function cases(): Record<string, string[]> {
  const two = join(base, 'posts-two');
  mkdirSync(two, { recursive: true });
  copyFileSync(join(TESTDATA, 'posts', 'every-construct.md'), join(two, 'every-construct.md'));
  writeFileSync(join(two, 'other.md'), OTHER);
  const one = join(base, 'one-project');
  mkdirSync(one, { recursive: true });
  copyFileSync(join(FIX, 'projects', 'robot-scene-memory.md'), join(one, 'robot-scene-memory.md'));
  const none = join(base, 'no-posts');
  mkdirSync(none, { recursive: true });
  const built = join(base, 'built.html');
  writeFileSync(built, readFileSync(join(ROOT, 'index.html'), 'utf8')
    .replace('<script type="module" src="/src/main.js"></script>', '<script type="module" crossorigin src="/app/index-test.js"></script>'));
  const site = ['--posts', join(FIX, 'posts'), '--projects', join(FIX, 'projects'), '--profile', join(FIX, 'profile.json')];
  return {
    real: [],
    posts: ['--posts', join(TESTDATA, 'posts')],
    'posts-two': ['--posts', two],
    site,
    minimal: ['--posts', none, '--projects', one, '--profile', join(FIX, 'profile-minimal.json')],
    'built-shell': [...site, '--shell', built],
  };
}

const isView = (rel: string) => rel.split('/').pop() === VIEW_FILE;

function ownPart(rel: string, data: Buffer): Buffer {
  if (rel === '.generated-files') return Buffer.from(data.toString('utf8').split('\n').filter((l) => !isView(l)).join('\n'), 'utf8');
  if (!rel.endsWith('.html')) return data;
  const text = data.toString('utf8');
  const head = text.slice(text.indexOf('<title>'), text.indexOf('<link rel="stylesheet"'));
  const main = text.slice(text.indexOf('<main id="page">'), text.indexOf('</main>') + 7);
  return Buffer.from(head + main, 'utf8');
}

function fingerprint(out: string): Record<string, string> {
  const print: Record<string, string> = {};
  for (const rel of files(out).filter((r) => !isView(r))) {
    const data = readFileSync(join(out, rel));
    print[rel] = rel.endsWith('.webp') ? 'webp' : createHash('sha256').update(canonicalFile(rel, ownPart(rel, data))).digest('hex');
  }
  return print;
}

describe('the page generator writes what tools/site.py wrote', () => {
  for (const [name, args] of Object.entries(cases())) {
    const live = existsSync(SITE_PY);
    test.skipIf(!live && name === 'real')(name, () => {
      const ts = join(base, name, 'ts');
      generate([...args, '--out', ts]);
      if (!live) {
        expect(fingerprint(ts)).toEqual(JSON.parse(readFileSync(join(FROZEN, name + '.json'), 'utf8')));
        return;
      }
      const py = join(base, name, 'py');
      execFileSync('python3', [SITE_PY, ...args, '--out', py], { cwd: ROOT, stdio: 'pipe' });
      expect(files(ts)).toEqual(files(py));
      for (const rel of files(py)) {
        const want = canonicalFile(rel, readFileSync(join(py, rel)));
        const got = canonicalFile(rel, readFileSync(join(ts, rel)));
        expect(got, rel).toBe(want);
      }
      if (process.env.GOLDEN_FREEZE && name !== 'real') {
        mkdirSync(FROZEN, { recursive: true });
        writeFileSync(join(FROZEN, name + '.json'), JSON.stringify(fingerprint(py), null, 1) + '\n');
      }
    }, 300_000);
  }
});
