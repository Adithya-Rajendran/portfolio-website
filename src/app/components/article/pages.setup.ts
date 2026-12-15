// The global setup of the component tests: the page generator writes the plain pages of the real data, and the tests get the data and the article of each page.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';
import { VIEW_FILE } from './types.ts';

export interface PageArticle {
  path: string;
  view: string;
  article: string;
}

declare module 'vitest' {
  export interface ProvidedContext {
    pages: PageArticle[];
    pageCount: number;
  }
}

const START = '<main id="page">\n', END = '\n</main>';

function run(args: string[]): void {
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`node ${args.join(' ')}: ${r.status}\n${r.stdout}${r.stderr}`);
}

export default function setup(project: TestProject): void {
  const out = mkdtempSync(join(tmpdir(), 'page-articles-'));
  try {
    run(['node_modules/vite/bin/vite.js', 'build', '--mode', 'pages', '--logLevel', 'warn']);
    run(['node_modules/.cache/pages/cli.js', '--out', out]);
    const all = readdirSync(out, { recursive: true, encoding: 'utf8' }).map((rel) => rel.split('\\').join('/')).sort();
    project.provide('pageCount', all.filter((rel) => rel.endsWith('/index.html') && rel !== 'station/index.html').length);
    project.provide('pages', all.filter((rel) => rel.endsWith('/' + VIEW_FILE)).map((rel) => {
      const dir = rel.slice(0, -VIEW_FILE.length), page = readFileSync(join(out, dir, 'index.html'), 'utf8');
      const start = page.indexOf(START) + START.length;
      return { path: '/' + dir, view: readFileSync(join(out, rel), 'utf8'), article: page.slice(start, page.indexOf(END, start)) };
    }));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}
