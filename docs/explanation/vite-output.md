---
type: explanation
title: The Vite output
depends: [docs/reference/build-files.md, docs/explanation/page-generator.md, docs/reference/endpoints.md, docs/reference/test-hooks.md, docs/explanation/page-layer.md]
---
# The Vite output

`pnpm build` makes the site that the servers send and that Cloudflare publishes.
It writes all files into `dist/`, and Git does not keep this directory.
[The build commands and files](../reference/build-files.md) gives the commands of `pnpm build`, their output and the configuration files.
[The page generator](page-generator.md) tells how the generator makes a page from the shell.

## The bundles

Vite makes a small bundle from `src/main.js`.
Vite makes a second bundle from `src/app/shell/boot.ts`, the engine and three.js, and `src/main.js` loads it only when the browser has WebGL 2.
The engine and three.js are in one file of the second bundle, because the parts of the engine that load later also use them.

The two bundles share only some small files, so a page of the station loads the small bundle and then the second bundle. The HTML of a page links to no file that the second bundle uses, so a page without JavaScript requests no script.

The hologram, the drone, the route map and the field of Comms each have a bundle.
A room loads only the bundle of its thing, and it starts this load when it reads its `scene.json`.
The code that builds the shaders of the next rooms also has a bundle.
The page loads this bundle only when the browser does not show the tab.

Vite also makes a bundle from `src/app/main.tsx` and Solid.
It makes a bundle from the demo and its CSS file, and a bundle for each part of UI SDK.
`src/main.js` loads the bundle of `src/app/main.tsx` when it starts, because Solid draws the head-up display.
The head-up display loads the bundle of the button of UI SDK after the first room loads.
`src/main.js` loads the bundle of the demo only for `ui=demo`. See [the page layer](page-layer.md#start).

The router of the addresses and `@solidjs/router` are in a different bundle, which the page loads when the opening of the first room starts.
The buttons of the room's things, the frame of the reader and its toast also have their bundles.
The page loads them after the first frame of the room.

Vite makes one CSS file from the style sheets that `index.html` links.
These style sheets give the properties of the site, the shell, the cover, the article and the plain page.
Each component of the page layer loads its style sheet, so its styles are in the CSS file of its bundle.
The name of each file in `/app/` has a hash of its content, so a new version of a file has a new name.
For this reason, the cache rule of `/app/*` is `immutable`. See [the cache rules](../reference/endpoints.md#cache-rules).

## The server of Vite

`pnpm dev` writes the pages into `public/` with `pnpm pages --shell index.html --out public`.
Then it starts the server of Vite, which serves `index.html`, `src/` and `public/`.
These pages load `/src/main.js` from the server of Vite, so a change to a script shows after a new load of the page.
For a path with no file, the server of Vite sends the status 404, as the published site does.
The server of Vite shows the review pages at `/src/pages/blueprint.html` and `/src/pages/asset.html`.

On the server of Vite and on each DEV host, `src/app/shell/boot.ts` also sets `window.__modules` for the tests. See [the test hooks](../reference/test-hooks.md#modules-for-the-tests).
