// Golden files of the published pages, article data, Markdown, feeds and assets.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { ROOT } from './paths.ts';
import { canonicalFile, files, generate, tmp } from './testing.ts';

const TESTDATA = join(ROOT, 'tools', 'testdata');
const FIX = join(TESTDATA, 'site');
const FROZEN = join(TESTDATA, 'golden');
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
    posts: ['--posts', join(TESTDATA, 'posts')],
    'posts-two': ['--posts', two],
    site,
    minimal: ['--posts', none, '--projects', one, '--profile', join(FIX, 'profile-minimal.json')],
    'built-shell': [...site, '--shell', built],
  };
}

function ownPart(rel: string, data: Buffer): Buffer {
  if (!rel.endsWith('.html')) return data;
  const text = data.toString('utf8');
  const head = text.slice(text.indexOf('<title>'), text.indexOf('<link rel="stylesheet"'));
  const start = text.indexOf('<nav id="pagenav"');
  const main = text.indexOf('<main');
  const end = text.indexOf('</main>');
  if (!head || start < 0 || main < start || end < main) throw new Error('Missing page content in ' + rel);
  return Buffer.from(head + text.slice(start, end + 7));
}

function fingerprint(out: string): Record<string, string> {
  const print: Record<string, string> = {};
  for (const rel of files(out)) {
    const data = readFileSync(join(out, rel));
    print[rel] = rel.endsWith('.webp') ? 'webp' : createHash('sha256').update(canonicalFile(rel, ownPart(rel, data))).digest('hex');
  }
  return print;
}

describe('the page generator matches the published file snapshots', () => {
  for (const [name, args] of Object.entries(cases())) {
    test(name, () => {
      const out = join(base, name, 'site');
      generate([...args, '--home', '--out', out]);
      const got = fingerprint(out);
      const path = join(FROZEN, name + '.json');
      if (process.env.GOLDEN_FREEZE === '1') writeFileSync(path, JSON.stringify(got, null, 1) + '\n');
      expect(got).toEqual(JSON.parse(readFileSync(path, 'utf8')));
    }, 300_000);
  }
});
