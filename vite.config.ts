// Vite configuration of the site build and of the review pages build
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import solid from '@solidjs/vite-plugin';
import { defineConfig, type Plugin, type BuildEnvironmentOptions, type UserConfig } from 'vite';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const DIST = resolve(ROOT, 'dist');
const PUBLIC = resolve(ROOT, 'public');
const PAGE_STYLES = '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="post.css">';

const common: BuildEnvironmentOptions = {
  outDir: DIST,
  target: 'esnext',
  assetsInlineLimit: 0,
  modulePreload: { polyfill: false },
};

function publicPages(): Plugin {
  return {
    name: 'arcadia:public-pages',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = req.url ?? '/';
        const path = url.split('?')[0];
        if (path.endsWith('/')) {
          const page = resolve(PUBLIC, '.' + decodeURIComponent(path), 'index.html');
          if (page.startsWith(PUBLIC + '/') && existsSync(page)) req.url = path + 'index.html' + url.slice(path.length);
        }
        next();
      });
    },
  };
}

function notFoundStyles(): Plugin {
  return {
    name: 'arcadia:404-styles',
    apply: 'build',
    closeBundle() {
      const links = readFileSync(resolve(DIST, 'index.html'), 'utf8').match(/<link rel="stylesheet"[^>]*>/g) ?? [];
      if (links.length === 0) throw new Error('dist/index.html links no stylesheet');
      const file = resolve(DIST, '404.html');
      const page = readFileSync(file, 'utf8');
      if (page.split(PAGE_STYLES).length !== 2) throw new Error('public/404.html must link style.css and post.css once');
      writeFileSync(file, page.replace(PAGE_STYLES, links.join('\n')));
      for (const name of ['@fontsource-variable/space-grotesk', '@fontsource/ibm-plex-mono']) {
        const license = readFileSync(resolve(ROOT, 'node_modules', name, 'LICENSE'));
        writeFileSync(resolve(DIST, 'vendor', name.split('/')[1] + '-LICENSE.txt'), license);
      }
    },
  };
}

const pages: UserConfig = {
  root: ROOT,
  publicDir: false,
  logLevel: 'warn',
  plugins: [solid()],
  build: {
    ssr: resolve(ROOT, 'src/pages/site/cli.ts'),
    outDir: resolve(ROOT, 'node_modules/.cache/pages'),
    emptyOutDir: true,
    target: 'node24',
    rollupOptions: { output: { entryFileNames: 'cli.js' } },
  },
};

export default defineConfig(({ mode }) => mode === 'pages' ? pages : mode === 'review'
  ? {
      root: resolve(ROOT, 'src/pages'),
      publicDir: false,
      build: {
        ...common,
        emptyOutDir: false,
        assetsDir: 'app/review',
        rollupOptions: { input: { blueprint: resolve(ROOT, 'src/pages/blueprint.html'), asset: resolve(ROOT, 'src/pages/asset.html') } },
      },
    }
  : {
      root: ROOT,
      appType: 'mpa',
      build: { ...common, emptyOutDir: true, assetsDir: 'app', sourcemap: 'hidden',
        modulePreload: { polyfill: false, resolveDependencies: (_file, deps, { hostType }) => hostType === 'html' ? deps.filter((file) => /\/plain-/.test(file)) : deps },
        rolldownOptions: { input: { index: resolve(ROOT, 'index.html'), station: resolve(ROOT, 'station/index.html') },
          output: { codeSplitting: { includeDependenciesRecursively: false, groups: [
          { name: 'name-check-stub', test: /@ui-sdk\/core\/dist\/foundation\/(text\/(locale|name-check-stub)|kernel\/bound-keys)\.js$/ },
          { name: 'plain', test: /vite\/preload-helper\.js$|\/src\/(engine\/(context|dev)\.js|app\/(shell\/plain|routes\/history|reader\/port)\.ts|content\/(load|reader)\.js|(tap|content\/(images|locations|navigation|reading-place)|engine\/reader-frame|flight\/(transit|pictures))\.ts)$/ },
          { name: 'signals', test: /\/src\/(app\/components\/points|flight\/labels|content\/scroll)\.ts$/ },
          { name: 'three', test: /\/node_modules\/(\.pnpm\/three@[^/]+\/node_modules\/)?three\/(build\/|examples\/jsm\/(loaders\/GLTFLoader|libs\/meshopt_decoder\.module|utils\/BufferGeometryUtils)\.js$)/ },
          { name: 'engine', test: /\/blender\/(inspection|surveyors)\.json$|\/src\/engine\/(?!(dev|context)\.js$|room\/(model|warm|skeleton|streaming)\.ts$|(frame-pacing|resolution|reader-frame|comms|drone|hologram|routemap)\.ts$)/ },
          { name: 'page', test: /\/src\/app\/(state\/(content|page|station)\.ts|(ui\/(Button|ScenePicks)|components\/(Hologram|ScrollKeys))\.tsx)$/, includeDependenciesRecursively: true },
        ] } } } },
      plugins: [solid({ diagnostics: true }), publicPages(), notFoundStyles()],
      optimizeDeps: { exclude: ['@ui-sdk/core'] },
    });
