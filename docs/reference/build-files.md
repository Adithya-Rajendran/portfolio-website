---
type: reference
title: The build commands and files
depends: [docs/reference/review-pages.md]
---
# The build commands and files

This reference gives the commands of `pnpm build`, their output and the files that hold the configuration of the build.

## Commands

The commands of `pnpm build` run in the sequence of the table.

| Command | Output |
|---|---|
| `vite build` | The files `dist/index.html` and `dist/station/index.html`, scripts and styles in `dist/app/` and the files from `public/`. |
| `vite build --mode review` | The review pages `dist/blueprint.html` and `dist/asset.html`, with their scripts in `dist/app/review/` |
| `pnpm pages --home --shell dist/index.html --out dist` | The pages, the JSON files and the endpoints from the two HTML files |

- [The review pages](review-pages.md) give the files that the upload does not include.
- `pnpm pages` uses `vite build --mode pages` to make `node_modules/.cache/pages/cli.js` for Node 24.
- `pnpm build` reads the packed rooms and images in `public/` without a new bake.

## Files

- three.js 0.181.2 comes from the `three` package.
- The Basis transcoder is not in the bundle. The KTX2 loader reads its two files from `public/vendor/basis/`.
- `public/404.html` does not move. After `vite build`, `pnpm build` replaces its two links to CSS files with the links of the home page.
- `vite.config.ts` holds the configuration for the site, the page generator and the review pages.
- Vite also writes a source map of the bundle in `dist/app/`. The page does not link to it, and `public/.assetsignore` keeps it out of the upload. The pictures tier reads the source map to find the function that contains each call to `Math.random`. Each of these functions has a fixed sequence of numbers. A table in `tools/docker/detsnap.mjs` gives one sequence to some functions, so a move of a function to a different file does not change the pictures. If the source map is not there, the pictures tier fails.
- `package.json` gives the scripts `dev`, `build` and `preview`, and the versions of the packages.
- `pnpm-lock.yaml` records the versions of all packages.
- The CI host installs the packages with `pnpm install --frozen-lockfile --ignore-scripts`, so no package runs a script when it installs.
