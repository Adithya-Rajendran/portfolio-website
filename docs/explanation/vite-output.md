---
type: explanation
title: The Vite output
depends: [docs/reference/build-files.md, docs/explanation/page-generator.md, docs/reference/endpoints.md, docs/reference/test-hooks.md, docs/explanation/page-layer.md, docs/explanation/exterior.md]
---
# The Vite output

`pnpm build` makes the site that the servers send and that Cloudflare publishes.
It writes all files into `dist/`, and Git does not keep this directory.
[The build commands and files](../reference/build-files.md) gives the commands of `pnpm build`, their output and the configuration files.
[The page generator](page-generator.md) tells how the generator makes a page from the shell.

## The bundles

Vite starts from `index.html` and `station/index.html`.
They share the small `plain` bundle for the navigation, content and checks of the browser.
It contains `src/content/locations.ts` and `src/flight/transit.ts` so the page can show the name of the next room while the engine loads.
The generator of the pages and the code of `plain` use `src/flight/pictures.ts` to select the same image for the screen.

The bundle also contains `replaceLocation()` of `src/app/routes/history.ts`.
The reader, the controls on the image of the room and the viewer of the drawings use it to change the current address.
The code of `src/main.js` can show [the view from orbit](exterior.md) without the scripts of the rooms.

Entry to a 3D room starts the load of `src/app/shell/boot.ts`, the engine and three.js.
The `three` bundle contains three.js, `GLTFLoader`, `BufferGeometryUtils` and `meshopt_decoder.module.js`.
The `engine` bundle contains the code of the station that uses these parts.
When only the engine changes, the browser can use the copy of `three` in its cache.

After the WebGL 2 check, `src/main.js` loads `src/engine/room/model.ts` in parallel with the engine.
The request for `scene.json` can start while the browser loads the engine.

The 3D rooms and the study share `src/glb.ts` to read the model files in `gzip`.
The page of the study uses `src/station/main.ts`.
It loads `src/glb.ts` and `src/station/orbit.ts` in parallel only when the visitor opens the exterior model.
The request for the model can start while three.js loads.

The hologram, the drone, the route map and the field of Comms each have a bundle.
A room loads only the bundle of its thing, and it starts this load when it reads its `scene.json`.
The code that builds the shaders of the next rooms also has a bundle.
With the `warm` switch on a DEV host, the page loads this bundle while the browser does not show the tab.

The `page` bundle contains Solid, the state of the page and the parts of UI SDK for the buttons of the picks.
These parts start together, so the browser uses one request for the group.
Only the rooms use `src/app/main.tsx`, because Solid draws the head-up display.
The browser can show the image and the first markers while it loads the controls of the room.

`src/main.js` loads the bundle of the demo only for `ui=demo`. See [the page layer](page-layer.md#start).

The router of the addresses and `@solidjs/router` are in a different bundle, which the page loads when the opening of the first room starts.
The page requests the bundle of `InspectBar` while the first room loads.
The frame of the reader and its toast have different bundles.
The page can request the frame when a thing with an article goes into focus.

The engine uses the dimensions in `station/design.json` for the marks on the rotors, and the hologram uses them for the model.
Vite gives the two bundles one copy of this data.
The controls of the clock in Fabrication have a bundle.
The other four exhibits share the bundle `Trials`.
The page requests the applicable bundle when an exhibit goes into focus or a link opens its example.

The bar uses `src/station/figures.ts` for the values of the hologram in the Atrium.
The example of `Arcadia` and the page of the study also use this code.
The same function gives the value of gravity at the floor in all three views.

The pages share the styles for the navigation and the values of `tokens.css`.
The portfolio adds the styles of the home page, the cover, the articles and the rooms.
The study adds `src/station/guide.css`.
Each component of the page layer loads its style sheet, so its styles are in the CSS file of its bundle.

The name of each file in `/app/` has a hash of its content, so a new version of a file has a new name.
For this reason, the cache rule of `/app/*` is `immutable`. See [the cache rules](../reference/endpoints.md#cache-rules).

## The server of Vite

`pnpm dev` writes the pages into `public/` with `pnpm pages --home --shell index.html --out public`.
The server uses `publicPages()` of `vite.config.ts` to find the file `index.html` for an address that ends in `/`.
It keeps the query of the address, so the test for the first view also works with this server.
For a path with no file, the server of Vite sends the status 404, as the published site does.
The server of Vite shows the review pages at `/src/pages/blueprint.html` and `/src/pages/asset.html`.

On the server of Vite and on each DEV host, `src/app/shell/boot.ts` also sets `window.__modules` for the tests. See [the test hooks](../reference/test-hooks.md#modules-for-the-tests).
