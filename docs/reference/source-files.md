---
type: reference
title: The source files
depends: [docs/reference/room-files.md, docs/reference/bake-runners.md, docs/reference/content-sources.md, docs/explanation/page-generator.md, docs/reference/review-pages.md, docs/explanation/vite-output.md, docs/explanation/page-layer.md]
---
# The source files

This reference gives the directories of the repository and the files that the site uses.

## Directories

| Directory | Contents |
|---|---|
| `src/` | The scripts and the CSS files of the site. See [the Vite output](../explanation/vite-output.md). |
| `src/engine/` | The scripts of the 3D station. `src/engine/station.ts` gives the `Station` that the page uses. |
| `src/app/` | The page layer in Solid. See [the page layer](../explanation/page-layer.md). |
| `src/app/ui/` | One file for each component of UI SDK that the page layer uses. |
| `src/app/state/` | The values of the `Station` as Solid accessors, the content of the site, and the functions of `boot()` that the page layer uses. |
| `src/app/shell/` | The start of the station page, the pointer and the keys of the visitor, the plain page and the test hooks. |
| `src/app/routes/` | The router of the addresses, and the room and the article that each address names. |
| `src/app/components/` | The components of the page layer. |
| `src/app/components/article/` | The components of an article that the page generator and the reader use, and the types of the data of an article. |
| `src/app/reader/` | The reader region of the page layer. See [the page layer](../explanation/page-layer.md). |
| `src/app/contact/` | The Contact region of the page layer: the links over the field of Comms. |
| `src/app/agent/` | The switch of the agent bridge and its rules. The rules allow some actions, refuse others, and send some to a person. |
| `src/content/` | The scripts that make the words of the rooms from the data, for the engine and for the page. |
| `src/pages/` | The review pages and their scripts. See [the review pages](review-pages.md). |
| `src/styles/` | The CSS files. |
| `public/` | The files that `pnpm build` copies into `dist/` with no change. |
| `public/assets/<room>/` | The packed files of each room. See [the room files](room-files.md). |
| `public/vendor/basis/` | The Basis transcoder of three.js 0.181.2. |
| `dist/` | The site that `pnpm build` makes. A static file server can serve it, for example `python3 tools/serve.py`. |
| `assets-src/<room>/` | The bake files of each room, which Git keeps. |
| `blender/` | The Blender scripts that make the rooms, bake them and make the probes and the backdrops. |
| `blender/remote/` | The scripts for the bake machines. See [the bake runners](bake-runners.md). |
| `data/` | The content of the portfolio. See [the content sources](content-sources.md). |
| `tools/` | The tools that pack the rooms, make the pages and run the checks. |
| `tools/migrate/` | `f1-layout.sh`, which moved the files of the site from `public/` to `src/`, and `f1-map.txt`, the list of the paths before and after the move. |
| `tests/e2e/` | The Playwright tests. |
| `docs/` | The documentation pages and the data files that the review pages read. |

Git does not keep the `.blend` files, `dist/` or `node_modules/`.

The Blender scripts make the `.blend` files.

## Files of the site

| File | Contents |
|---|---|
| `index.html` | The shell of the site. [The page generator](../explanation/page-generator.md) makes each page from the copy that Vite writes to `dist/index.html`. |
| `public/content.json` | All words of the rooms: the text of the pages, the wall screens, the hologram labels and the route stops. Change the words of the rooms in this file. |
| `src/main.js` | The entry of the page. Without WebGL 2 it keeps the plain page. With WebGL 2 it loads three.js, the engine, `src/app/shell/boot.ts` and the page layer. |
| `src/app/main.tsx` | `mount()`, which draws the page layer in `<div id="app">`. |
| `src/app/ui/Agent.tsx` | The agent bridge: the `station` component with the rooms and `close`, and the WebMCP tools when the browser has WebMCP. The bridge also gives `data-agent-confirm` to each link that goes to another site, so that a person must accept that link. |
| `src/engine/station.ts` | The renderer, the camera, the draw of each frame, the governor and the moves from room to room. |
| `src/app/shell/boot.ts` | The start of the station page. It makes the `Station` and the page layer, and it makes the room and the address agree. |
| `src/app/routes/address.ts` | The room and the article that an address names, and the address of a room. |
| `src/app/components/Hud.tsx` | The head-up display: the name of the station, the nav, the hero, the facts and the hint, in `Nav.tsx`, `Hero.tsx`, `Facts.tsx` and `Hint.tsx`. |
| `src/app/components/Bar.tsx` | The inspect bar: the bar and `#named`. The controls are in `InspectBar.tsx` and the menu of stops is in `Stops.tsx`. |
| `src/app/components/Cover.tsx` | The cover `#loader` and the message of a failure. `Offer.tsx` has the offer `#stepin`. |
| `src/app/shell/plain.ts` | The plain page with the notice `#nogl`, and the message of a failure before the page layer draws the cover. At `/`, a failure sets `inert` on the page under the cover. |
| `src/engine/room/index.ts` | `loadRoom()`, the loader that makes a room from its packed files. |
| `src/engine/room/info.ts` | The types of `scene.json`, of the words of a room and of the values that the loader uses. |
| `src/engine/room/phases.ts` | The angle of the sky and the three phases of the orrery. |
| `src/engine/room/textures.ts` | The KTX2 textures of a room, their two parts and their layers. |
| `src/engine/room/lamps.ts` | The lamps that each mesh can see, and the lamps for each part of the room. |
| `src/engine/room/materials.ts` | The materials of a room, with one builder for each type. |
| `src/engine/room/sky.ts` | The sky, the sun and the effects of light in the room, with the points that `Math.random` gives for them. |
| `src/engine/room/graph.ts` | The scene graph of a room and the things in the room. |
| `src/engine/room/picks.ts` | The picks of a room, with one function for each type. |
| `src/engine/room/frame.ts` | The work of a room for each frame. |
| `src/engine/screens.ts`, `src/engine/hologram.ts`, `src/engine/routemap.ts` | The wall screens, the hologram and the route map. |
| `src/engine/post.ts` | The image passes after the render. |
| `src/engine/lighting.ts` | The effects of light after the render: the sun shafts, the depth haze, the streaks and the lens. |
| `src/engine/taa.ts` | TAA: the sequence of camera positions, the motion of the things that move, and the pass that adds the frames. |
| `src/app/shell/lobby.ts` | `window.__lobby` with the state of the display that the tests read. |
| `src/engine/comms.ts` | The field of Comms, the image of each link and the place of each link on the screen. |
| `src/engine/kit/` | The functions that the other scripts share, in `index.ts`, `canvas.ts`, `motion.ts` and `view.ts`. |
| `src/content/load.js` | The requests for `content.json` and for the posts, the projects and the profile. `src/main.js` sends them while the station code loads. |
| `src/content/site.js` | The function that fills the rooms from the data: the placards, the route stops and the shelves of the Library. |
| `src/engine/reader3d.ts` | The reader in the 3D station: the READ glyph, the reader panel, its light and the place of `#reader` on the screen. |
| `src/engine/opening/scan.ts`, `receive.ts`, `unfold.ts` | The three ways that a thing opens for the reader. |
| `src/engine/types-f4c.d.ts` | The types of the reader and of the three ways that a thing opens. |
| `src/styles/tokens.css` | The CSS properties of the site that the other style sheets use: the colors, the edge and the text. |
| `src/styles/base.css` | The styles of the shell: the root elements and the canvas `#scene`. |
| `src/styles/cover.css` | The styles of `#loader`, of the notice `#nogl` over the station, and of the cover on a page that a visitor reads. |
| `src/styles/post.css` | The styles of an article and of a list of articles, in the reader and on a plain page. |
| `src/styles/page.css` | The styles of the pages that a visitor reads without the station, and of `#pagenav`. |
| `src/styles/hud.css` | The styles of `#hud`: the nav, the hero, the facts and the hint. |
| `src/styles/bar.css` | The styles of `#inspectbar`: the name, the tour, the ways and READ. |
| `src/styles/picks.css` | The styles of `#lock`, `#cue` and the buttons over the picks. |
| `src/styles/offer.css` | The styles of the offer `#stepin`. |
| `src/styles/reader.css` | The styles of `#reader` and of the note that the reader shows after it copies code. |
| `src/styles/contact.css` | The styles of `section#comms` and its links. |
| `src/styles/demo.css` | The styles of the demo of the page layer and of its control. |
| `src/pages/blueprint.html` | The 3D blueprint of the station. See [the review pages](review-pages.md). |
| `vite.config.ts`, `package.json`, `pnpm-lock.yaml` | The configuration of Vite, the scripts of pnpm and the versions of the packages. |

## Images of Earth

The images of Earth come from two NASA images, which are in the public domain.

`blender/textures_dl/README.txt` gives the sources.
