---
type: explanation
title: The Vite output
depends: [docs/explanation/page-generator.md, docs/reference/review-pages.md, docs/reference/endpoints.md, docs/reference/test-hooks.md, docs/explanation/page-layer.md]
---
# The Vite output

`pnpm build` makes the site that the servers send and that Cloudflare publishes.
It writes all files into `dist/`, and Git does not keep this directory.

## Commands

`pnpm build` runs these three commands, in this sequence:

| Command | Output |
|---|---|
| `vite build` | `dist/index.html`, the bundles and the CSS files in `dist/app/`, and a copy of each file of `public/` |
| `vite build --mode review` | The review pages `dist/blueprint.html` and `dist/asset.html`, with their scripts in `dist/app/review/` |
| `python3 tools/site.py --shell dist/index.html --out dist` | The pages, the JSON files and the endpoints, from the shell that Vite wrote |

- [The page generator](page-generator.md) tells how the generator makes a page from the shell.
- [The review pages](../reference/review-pages.md) tells which pages the upload does not include.

## Files

Vite makes a small bundle from `src/main.js`.
Vite makes a second bundle from `src/legacy-shell/shell.js`, the engine and three.js, and `src/main.js` loads it only when the browser has WebGL 2.

The two bundles share no file, so a page of the station loads the small bundle and then the second bundle. The HTML of a page links to no file that the second bundle uses, so a page without JavaScript requests no script.

Vite also makes a bundle from `src/app/main.tsx` and Solid, and a bundle from the demo, its CSS file and UI SDK.
`src/main.js` loads these two bundles only for the page layer. See [the page layer](page-layer.md#start).

Vite makes one CSS file from `src/styles/style.css` and `src/styles/post.css`.
The name of each file in `/app/` has a hash of its content, so a new version of a file has a new name.
For this reason, the cache rule of `/app/*` is `immutable`. See [the cache rules](../reference/endpoints.md#cache-rules).

- three.js 0.181.2 comes from the `three` package.
- The Basis transcoder is not in the bundle. The KTX2 loader reads its two files from `public/vendor/basis/`.
- `public/404.html` does not move. After `vite build`, `pnpm build` changes its two links to CSS files into the link to the CSS file in `dist/app/`.
- `vite.config.ts` holds the configuration of the two Vite commands.
- Vite also writes a source map of the bundle in `dist/app/`. The page does not link to it, and `public/.assetsignore` keeps it out of the upload. The pictures tier reads the source map to find the function that contains each call to `Math.random`. Each of these functions has a fixed sequence of numbers. A table in `tools/docker/detsnap.mjs` gives one sequence to some functions, so a move of a function to a different file does not change the pictures. If the source map is not there, the pictures tier fails.
- `package.json` gives the scripts `dev`, `build` and `preview`, and the versions of the packages.
- `pnpm-lock.yaml` records the versions of all packages.
- The CI host installs the packages with `pnpm install --frozen-lockfile --ignore-scripts`, so no package runs a script when it installs.

## The server of Vite

`pnpm dev` writes the pages into `public/` with `tools/site.py --shell index.html --out public`.
Then it starts the server of Vite, which serves `index.html`, `src/` and `public/`.
These pages load `/src/main.js` from the server of Vite, so a change to a script shows after a new load of the page.
For a path with no file, the server of Vite sends the status 404, as the published site does.
The server of Vite shows the review pages at `/src/pages/blueprint.html` and `/src/pages/asset.html`.

On the server of Vite and on each DEV host, `src/legacy-shell/shell.js` also sets `window.__modules` for the tests. See [the test hooks](../reference/test-hooks.md#modules-for-the-tests).
