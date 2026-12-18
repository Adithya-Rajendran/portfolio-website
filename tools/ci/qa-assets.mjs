// QA report paths and deployment file checks.
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = realpathSync(resolve(import.meta.dirname, '../..'));
const site = join(root, 'dist');
const forbidden = /^(?:\.?qa360|qa-(?:results|summary)\.json|tests|tools|test-results|playwright-report|blob-report|playwright\.config\..+|.+\.spec\.[cm]?[jt]sx?)$/i;
const markers = /\b(?:__qaGeometry|__qaClock|ARCADIA_QA_TARGET|ARCADIA_QA_PHASE)\b|tools\/qa360\/|tests\/e2e\//;

function contains(base, path) {
  const rel = relative(base, path);
  return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
}

export function reportPath(input) {
  const dest = resolve(input);
  let parent = dest;
  while (!existsSync(parent)) {
    if (dirname(parent) === parent) throw new Error('Missing report parent directory');
    parent = dirname(parent);
  }
  const physical = resolve(realpathSync(parent), relative(parent, dest));
  for (const path of [dest, physical]) {
    if (contains(path, root) || [site, join(root, 'public')].some((base) => contains(base, path)))
      throw new Error('Keep QA reports outside public/ and dist/');
  }
  return dest;
}

export function checkAssets(dir = site) {
  if (!existsSync(join(dir, 'index.html'))) throw new Error('Build the site before checking its files');
  let files = 0;
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const file = join(entry.parentPath, entry.name);
    if (entry.isSymbolicLink() || forbidden.test(entry.name) ||
        (entry.isFile() && /\.(?:[cm]?js|html|css)$/i.test(entry.name) && markers.test(readFileSync(file, 'utf8'))))
      throw new Error('Unexpected QA file or link in the site: ' + relative(dir, file));
    if (entry.isFile()) files++;
  }
  return files;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log('Checked ' + checkAssets() + ' build files for QA tools and reports');
