// The page generator: reads data/ and writes the plain pages, the JSON files and the files beside them into a folder
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, rmdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, parse, relative, sep } from 'node:path';
import type { Rec } from './data.ts';
import { humanDate, listing, portfolioJson, profileJson, versioned } from './data.ts';
import { ContentError, Exit } from './errors.ts';
import { buildExtras, resume } from './extras.tsx';
import { encode, imageFile, imageInfo } from './images.ts';
import { RESERVED_PREFIXES, RUNTIME_IDS } from './ids.ts';
import { Doc, renderMarkdown } from './markdown.ts';
import type { Made, Site } from './pages.tsx';
import { aboutPage, contactPage, experiencePage, homePage, listPage, portfolioPage, postPage, projectPage } from './pages.tsx';
import { stationDesign, stationPage, stationText } from './station.tsx';
import { DATA, PYTHON, ROOT, SHELL, SITE } from './paths.ts';
import { experimentData } from '../../content/experiment-data.ts';
import { study } from '../../content/locations.ts';
import type { PublishedPage } from '../../content/portfolio.ts';
import { articleText, homeText, viewPath } from './reading.ts';
import { VIEW_FILE } from '../../app/components/article/types.ts';
import { codePointCompare, dumps, quote, startsWith, strip } from './py.ts';

export { RESERVED_PREFIXES, RUNTIME_IDS };
export const KEEP = Symbol('keep');
export const RECORD = '.generated-files';
export const OWNED = ['blog/', 'portfolio/', 'about/', 'experience/', 'contact/', 'media/', 'profile.json', 'station/index.html', 'station/index.md'];

export type Output = Buffer | typeof KEEP;
export type Outputs = Map<string, Output>;
export type Say = (line: string) => void;
export type Loaded = { posts: Rec[]; projects: Rec[]; profile: Rec };

export function loadData(postsDir: string, projectsDir: string, profilePath: string): Loaded {
  const r = spawnSync(PYTHON, ['-I', '-X', 'utf8', join(ROOT, 'tools', 'site_data.py'), '--posts', postsDir, '--projects', projectsDir, '--profile', profilePath],
    { encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Exit('pages: tools/site_data.py failed\n' + r.stdout + r.stderr);
  const data = JSON.parse(r.stdout) as Loaded & { error?: string };
  if (data.error !== undefined) throw new ContentError(data.error);
  return data;
}

export function bodyStart(path: string): number {
  const lines = readFileSync(path, 'utf8').replace(/\r\n/g, '\n').split('\n');
  let k = lines.indexOf('---', 1) + 1;
  while (k < lines.length && lines[k] === '') k += 1;
  return k + 1;
}

function pyRel(path: string): string {
  return relative(process.cwd(), path) || '.';
}

function addFiles(outputs: Outputs, doc: Doc): void {
  for (const [name, src] of doc.files) {
    const data = readFileSync(src);
    const have = outputs.get('blog/files/' + name);
    if (have !== undefined && (have === KEEP || !have.equals(data))) throw new ContentError(doc.name + ': two different files are both called ' + name);
    outputs.set('blog/files/' + name, data);
  }
}

export type Built = { outputs: Outputs; posts: Rec[]; projects: Rec[]; profile: Rec; warnings: string[] };

export function build(postsDir: string, out: string, projectsDir: string | null = null, profilePath: string | null = null, shellPath = SHELL,
  say: Say = () => {}, home = false): Built {
  const shell = readFileSync(shellPath, 'utf8');
  const taken = new Set<string>([...shell.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]!));
  taken.add('page');
  taken.add('pagenav');
  for (const id of RUNTIME_IDS) taken.add(id);
  const projDir = projectsDir || join(DATA, 'projects');
  const { posts, projects, profile } = loadData(postsDir, projDir, profilePath || join(DATA, 'profile.json'));
  const bySlug = new Map<string, Rec>(posts.map((p) => [p.slug, p]));
  const byProject = new Map<string, Rec>(projects.map((p) => [p.slug, p]));
  const outputs: Outputs = new Map();
  const cv = resume(profile);
  const site: Site = { taken, posts: bySlug, projects: byProject, resume: cv && '/resume/' + quote(cv[0]) };
  if (home) outputs.set('index.html', Buffer.from(homePage(shell, profile, projects, posts, site.resume)));
  const documents: PublishedPage[] = [];
  function publish(path: string, kind: PublishedPage['kind'], title: string, markdown: string) {
    const project = kind === 'project' ? byProject.get(path.split('/')[2]!) : undefined;
    const trial = study(project?.slug);
    const demo = trial && { label: trial.action, url: SITE + trial.url };
    const model = path === '/station/' ? 'station' : trial?.model;
    const experiment = model && experimentData(model, stationDesign);
    documents.push({ path, url: SITE + path, kind, title, markdown, status: project?.status, demo, experiment });
    outputs.set(path.slice(1) + 'index.md', Buffer.from(markdown));
  }
  publish('/', 'home', profile.name, homeText(profile, projects, posts, site.resume));
  const station = join(dirname(shellPath), 'station', 'index.html');
  const template = readIfThere(station)?.toString('utf8') ?? readFileSync(join(ROOT, 'station', 'index.html'), 'utf8');
  outputs.set('station/index.html', Buffer.from(stationPage(template, profile)));
  publish('/station/', 'page', 'Arcadia Station', stationText(profile));
  function setPage(made: Made): void {
    const { view } = made;
    const path = viewPath(view), dir = path.slice(1);
    outputs.set(dir + 'index.html', Buffer.from(made.text));
    outputs.set(dir + VIEW_FILE, Buffer.from(JSON.stringify(view) + '\n'));
    const title = view.kind === 'blog' ? 'Writing' : view.kind === 'portfolio' ? 'Projects' : view.title;
    publish(path, view.kind, title, articleText(view, profile.name));
  }
  const entries: Rec[] = [];
  const media = new Map<string, [string, [number, number]]>();
  const warnings: string[] = [];
  for (const p of posts) {
    const path = join(postsDir, p.slug + '.md');
    const doc = new Doc(pyRel(path), bodyStart(path), taken, new Set(bySlug.keys()), '/blog/media', new Set(byProject.keys()));
    const [body] = renderMarkdown(p.body, 'post', 1, doc);
    setPage(postPage(shell, p, doc, body, profile, site));
    if (p.image) outputs.set('blog/media/' + p.image, readFileSync(imageFile(p.image)!));
    addFiles(outputs, doc);
    for (const [k, v] of doc.media) media.set(k, v);
    warnings.push(...doc.warnings);
    entries.push({
      slug: p.slug, url: '/blog/' + p.slug + '/', title: p.title, description: p.description, published: p.published, revised: p.revised,
      date: humanDate(p.published), minutes: p.minutes, words: p.words, tags: p.tags, sections: doc.sections,
    });
  }
  const v = createHash('sha256').update(dumps(entries, { sortKeys: true }), 'utf8').digest('hex').slice(0, 8);
  outputs.set('blog/index.json', Buffer.from(dumps({ v, posts: entries }, { indent: 1 }) + '\n', 'utf8'));
  setPage(listPage(shell, entries, profile));

  const order = listing(projects).flat();
  const pages: [Made, Doc][] = [];
  order.forEach((p, i) => {
    const path = join(projDir, p.slug + '.md');
    const doc = new Doc(pyRel(path), null, site.taken, new Set(site.posts.keys()), '/media', new Set(site.projects.keys()));
    doc.firstLine = bodyStart(path);
    const next = order.length > 1 ? order[(i + 1) % order.length]! : null;
    pages.push(projectPage(shell, p, doc, profile, site, next));
  });
  for (const make of [portfolioPage, aboutPage, experiencePage, contactPage]) pages.push(make(shell, profile, site));
  for (const [made, doc] of pages) {
    setPage(made);
    addFiles(outputs, doc);
    for (const [k, val] of doc.media) media.set(k, val);
    warnings.push(...doc.warnings);
  }
  outputs.set('portfolio/index.json', versioned('projects', portfolioJson(projects)));
  outputs.set('profile.json', versioned(null, profileJson(profile, site.resume)));
  outputs.set('pages.json', Buffer.from(JSON.stringify(documents) + '\n'));
  outputs.set('llms-full.txt', Buffer.from(documents.map((d) => d.markdown).join('\n---\n\n')));

  const tmp = mkdtempSync(join(tmpdir(), 'site-'));
  try {
    for (const [rel, [src, size]] of [...media].sort((a, b) => codePointCompare(a[0], b[0]))) {
      const have = join(out, rel);
      let same = false;
      try {
        if (statSync(have).isFile()) {
          const info = imageInfo(have);
          same = info[0] === size[0] && info[1] === size[1];
        }
      } catch (e) {
        if (!(e instanceof Error && 'code' in e)) throw e;
      }
      if (same) {
        outputs.set(rel, KEEP);
      } else {
        say('encoding ' + relative(ROOT, src) + ' at ' + size[0] + 'x' + size[1]);
        outputs.set(rel, encode(src, size, tmp));
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return { outputs, posts, projects, profile, warnings };
}

export function realpath(p: string): string {
  const absolute = isAbsolute(p) ? p : join(process.cwd(), p);
  let cur = parse(absolute).root;
  const parts = absolute.slice(cur.length).split(sep === '\\' ? /[\\/]/ : sep);
  for (const name of parts) {
    if (!name || name === '.') continue;
    if (name === '..') {
      cur = dirname(cur);
      continue;
    }
    const next = join(cur, name);
    let link: string | null = null;
    try {
      if (lstatSync(next).isSymbolicLink()) link = readlinkSync(next);
    } catch {
      link = null;
    }
    cur = link === null ? next : realpath(isAbsolute(link) ? link : join(cur, link));
  }
  return cur;
}

export function outPath(out: string, rel: string): string {
  const root = realpath(out);
  const path = realpath(isAbsolute(rel) ? rel : join(root, rel));
  if (path === root || !(path.startsWith(root.endsWith(sep) ? root : root + sep))) {
    throw new ContentError(rel + ': refused, it is not inside ' + out);
  }
  return path;
}

function isFileNoLink(path: string): boolean {
  try {
    const st = lstatSync(path);
    return st.isFile();
  } catch {
    return false;
  }
}

function listDir(path: string): string[] {
  try {
    return readdirSync(path);
  } catch {
    return [];
  }
}

function walkUp(top: string, visit: (folder: string, files: string[]) => void): void {
  let entries;
  try {
    entries = readdirSync(top, { withFileTypes: true });
  } catch {
    return;
  }
  const dirs: string[] = [], files: string[] = [];
  for (const e of entries) {
    const full = join(top, e.name);
    let isDir = e.isDirectory();
    if (e.isSymbolicLink()) {
      try {
        isDir = statSync(full).isDirectory();
      } catch {
        isDir = false;
      }
      if (isDir) {
        dirs.push(e.name);
        continue;
      }
    }
    if (isDir) {
      walkUp(full, visit);
      dirs.push(e.name);
    } else files.push(e.name);
  }
  visit(top, files);
}

function readIfThere(path: string): Buffer | null {
  try {
    return readFileSync(path);
  } catch (e) {
    if ((e as { code?: string }).code === 'ENOENT') return null;
    throw e;
  }
}

function writeAtomic(path: string, data: Buffer): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path + '.tmp', data);
  renameSync(path + '.tmp', path);
}

export function writeOutputs(out: string, given: Outputs, say: Say = () => {}, prune: string[] = ['blog']): void {
  let written = 0, unchanged = 0, removed = 0;
  const outputs: Outputs = new Map(given);
  const names = [...outputs.keys()].sort(codePointCompare);
  outputs.set(RECORD, Buffer.from('# Written by the page generator (src/pages/site/build.ts): the files of its last run, which the next removes if it no longer makes them.\n'
    + names.map((rel) => rel + '\n').join(''), 'utf8'));
  const paths = new Map([...outputs.keys()].map((rel) => [rel, outPath(out, rel)]));
  const stale: [string, string][] = [];
  let earlier: string[] = [];
  const record = readIfThere(join(out, RECORD));
  if (record) earlier = record.toString('utf8').split(/\r\n|\r|\n/).filter((l) => strip(l) && !l.startsWith('#')).map(strip);
  const root = realpath(out);
  for (const rel of [...new Set(earlier)].filter((r) => !outputs.has(r)).sort(codePointCompare)) {
    if (rel.includes('\\') || rel.split('/').includes('..') || rel.startsWith('/')) continue;
    let path: string;
    try {
      path = outPath(out, rel);
    } catch (e) {
      if (e instanceof ContentError) continue;
      throw e;
    }
    const real = relative(root, realpath(path)).split(sep).join('/');
    if (real === rel && startsWith(rel, OWNED)) stale.push([rel, path]);
  }
  for (const [rel, data] of [...outputs].sort((a, b) => codePointCompare(a[0], b[0]))) {
    const path = paths.get(rel)!;
    if (data === KEEP) {
      unchanged += 1;
      continue;
    }
    const have = readIfThere(path);
    if (have && have.equals(data)) {
      unchanged += 1;
      continue;
    }
    writeAtomic(path, data);
    say('wrote ' + rel);
    written += 1;
  }
  for (const [rel, path] of stale) {
    if (isFileNoLink(path)) {
      unlinkSync(path);
      say('removed ' + rel);
      removed += 1;
      let folder = dirname(path);
      while (folder !== root && listDir(folder).length === 0 && (() => { try { return statSync(folder).isDirectory(); } catch { return false; } })()) {
        rmdirSync(folder);
        folder = dirname(folder);
      }
    }
  }
  for (const top of prune) {
    const topDir = join(out, top);
    walkUp(topDir, (folder, files) => {
      for (const f of files.sort(codePointCompare)) {
        const rel = relative(out, join(folder, f)).split(sep).join('/');
        if (!outputs.has(rel)) {
          unlinkSync(join(outPath(out, dirname(rel)), f));
          say('removed ' + rel);
          removed += 1;
        }
      }
      if (listDir(folder).length === 0 && folder !== topDir) rmdirSync(outPath(out, relative(out, folder)));
    });
  }
  say(written + ' written, ' + unchanged + ' unchanged, ' + removed + ' removed');
}

export function writeExtras(out: string, files: Map<string, Buffer>, say: Say = () => {}): void {
  for (const [rel, data] of [...files].sort((a, b) => codePointCompare(a[0], b[0]))) {
    const path = join(out, rel);
    const have = readIfThere(path);
    if (have && have.equals(data)) continue;
    writeAtomic(path, data);
    say('wrote ' + rel);
  }
  const folder = join(out, 'resume');
  for (const f of listDir(folder).sort(codePointCompare)) {
    if (!files.has('resume/' + f)) {
      unlinkSync(join(folder, f));
      say('removed resume/' + f);
    }
  }
  try {
    if (statSync(folder).isDirectory() && listDir(folder).length === 0) rmdirSync(folder);
  } catch {
    return;
  }
}

export type Options = { posts: string; projects: string; profile: string; out: string; shell: string; home: boolean };

export function parseArgs(argv: string[]): Options {
  const o: Options = { posts: join(DATA, 'posts'), projects: join(DATA, 'projects'), profile: join(DATA, 'profile.json'), out: join(ROOT, 'public'), shell: SHELL, home: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--home') { o.home = true; continue; }
    const m = /^--(posts|projects|profile|out|shell)(?:=(.*))?$/.exec(argv[i]!);
    if (!m) throw new Exit('usage: pages [--posts DIR] [--projects DIR] [--profile FILE] [--out DIR] [--shell FILE] [--home]\nunknown argument: ' + argv[i]);
    const value = m[2] ?? argv[++i];
    if (value === undefined) throw new Exit('pages: --' + m[1] + ' needs a value');
    o[m[1] as Exclude<keyof Options, 'home'>] = value;
  }
  return o;
}

export function main(argv: string[] = [], say: Say = (l) => { process.stdout.write(l + '\n'); }, warn: Say = (l) => { process.stderr.write(l + '\n'); }): void {
  const a = parseArgs(argv);
  let built: Built, extras: Map<string, Buffer>;
  try {
    built = build(a.posts, a.out, a.projects, a.profile, a.shell, say, a.home);
    extras = buildExtras(built.posts, built.profile, built.projects);
    for (const rel of extras.keys()) outPath(a.out, rel);
    for (const rel of built.outputs.keys()) outPath(a.out, rel);
  } catch (e) {
    if (e instanceof ContentError) throw new Exit('pages: ' + e.message + '\nnothing was written');
    throw e;
  }
  for (const w of built.warnings) warn('warning: ' + w);
  writeOutputs(a.out, built.outputs, say);
  writeExtras(a.out, extras, say);
}
