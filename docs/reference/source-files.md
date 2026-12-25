---
type: reference
title: The source files
depends: [docs/reference/room-files.md, docs/reference/station-model.md, docs/reference/agent-tools.md, docs/how-to/render-arrival.md, docs/reference/bake-runners.md, docs/reference/content-sources.md, docs/explanation/page-generator.md, docs/reference/review-pages.md, docs/explanation/vite-output.md, docs/explanation/page-layer.md, docs/reference/visitor-controls.md]
---
# The source files

This reference gives the directories of the repository and the files that the site uses.

## Directories

| Directory | Contents |
|---|---|
| `src/` | The scripts and the CSS files of the site. See [the Vite output](../explanation/vite-output.md). |
| `station/` | The design data, Python scripts and HTML of [the station study](station-model.md). |
| `src/flight/` | The view of the exterior at home and the images for the moves to the rooms. |
| `src/station/` | The scripts and styles of the model, the checks and the drawing viewer at `/station/`. |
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
| `src/pages/` | [The review pages](review-pages.md) and their scripts. |
| `src/pages/site/` | The generator of the pages, endpoints and files for agents. |
| `src/styles/` | The CSS files. |
| `public/` | The files that Vite copies into `dist/` before the page generator runs. |
| `public/arrival/` | The AVIF and WebP images of the exterior and the rooms. |
| `public/flight/` | The two models of the station for the home page. |
| `public/station/` | The drawings, files for CAD, exterior model and data of the study. |
| `public/assets/<room>/` | The packed files of each room. See [the room files](room-files.md). |
| `public/vendor/basis/` | The Basis transcoder of three.js 0.181.2. |
| `dist/` | The site that `pnpm build` makes. A static file server can serve it, for example `python3 tools/serve.py`. |
| `assets-src/<room>/` | The bake files of each room, which Git keeps. |
| `blender/` | The scripts for the rooms, bakes, probes, backdrops and [images of each room](../how-to/render-arrival.md). |
| `blender/remote/` | The scripts for the bake machines. See [the bake runners](bake-runners.md). |
| `data/` | The content of the portfolio. See [the content sources](content-sources.md). |
| `tools/` | The tools that pack the rooms, make the pages and run the checks. |
| `tools/qa360/` | The checks of the six rooms and the images for local review. |
| `tools/formal/` | The proofs of the site code. |
| `tools/migrate/` | `f1-layout.sh`, which moved the files of the site from `public/` to `src/`, and `f1-map.txt`, the list of the paths before and after the move. |
| `tests/e2e/` | The Playwright tests. |
| `docs/` | The documentation pages and the data files that the review pages read. |

Git does not keep the `.blend` files, `dist/` or `node_modules/`.

The Blender scripts make the `.blend` files.

## Files of the site

| File | Contents |
|---|---|
| `index.html`, `station/index.html` | The HTML for [the page generator](../explanation/page-generator.md). |
| `src/pages/site/home.tsx` | The view from orbit, projects and posts of the home page. |
| `src/pages/site/station.tsx` | The HTML and Markdown of the study. |
| `src/pages/site/blueprint.tsx` | The first drawing of the station and its six links to the floor plans. |
| `src/pages/site/arrival.tsx` | The AVIF and WebP files for each room and the button for 3D. |
| `src/pages/site/reading.ts` | The text of the home page and articles in Markdown. |
| `src/flight/main.ts` | The start of the 3D view from orbit and the change of quality from frame times. |
| `src/flight/assembly.ts` | The geometry that parts of the station share and the loader for the `.arc` files. |
| `src/flight/camera.ts`, `src/flight/frames.json` | The camera poses and positions of the links to cabins. |
| `src/flight/transit.ts` | The image that shows while each room loads. |
| `src/flight/guidance.ts` | The markers and controls on that image before the first frame. |
| `src/station/main.ts` | The controls of the study and the start of the 3D viewer. |
| `src/station/figures.ts` | The change of gravity, power and heat values from the controls. |
| `src/station/drawings.ts`, `src/station/orbit.ts` | The viewers for the drawings and exterior model. |
| `public/content.json` | The words of the rooms, books, hologram and route stops. |
| `src/main.js` | The entry of the portfolio with the button for 3D and the check for WebGL 2. |
| `src/glb.ts` | The code that reads the `.glb.gz` files of the station and its rooms. |
| `src/app/main.tsx` | `mount()`, which draws the page layer in `<div id="app">`. |
| `src/app/ui/Agent.tsx` | The agent bridge: the `station` component with the rooms and `close`, and the WebMCP tools when the browser has WebMCP. The bridge also gives `data-agent-confirm` to each link that goes to another site, so that a person must accept that link. |
| `src/engine/station.ts` | The renderer, the camera, the draw of each frame, the governor and the moves from room to room. |
| `src/app/shell/boot.ts` | The start of the station page. It makes the `Station` and the page layer, and it makes the room and the address agree. |
| `src/app/shell/opening.ts` | The first frame of a room and the start of the router and the agent bridge. |
| `src/app/routes/address.ts` | The room and the article that an address names, and the address of a room. |
| `src/app/components/Directory.tsx` | The dialog of the room with links to the picks, rooms and settings. |
| `src/app/components/points.ts`, `src/app/components/pinboard.ts` | The names and positions of the markers on the picks. |
| `src/app/components/Hud.tsx` | The mark of the station, the name of the room, the room controls and the hero. |
| `src/app/components/Hologram.tsx` | The position, light and close button of a hologram. |
| `src/app/components/ScrollKeys.tsx` | The buttons that move a list in a hologram. |
| `src/app/components/Bar.tsx` | The inspect bar: the bar and `#named`. The controls are in `InspectBar.tsx` and the menu of stops is in `Stops.tsx`. |
| `src/app/components/StationCard.tsx` | The values and room links of [the hologram in the Atrium](visitor-controls.md#the-hologram-in-the-atrium). |
| `src/app/components/ClockTest.tsx` | The controls of `Find the clock` in Fabrication. |
| `src/app/components/Trials.tsx` | The four other examples of [the tour in Fabrication](visitor-controls.md#the-tour-in-fabrication). |
| `src/app/components/Cover.tsx` | The cover `#loader` with the bar and the message of a failure. |
| `src/app/shell/plain.ts` | The notice `#nogl` and the message when the room fails to load. |
| `src/engine/room/index.ts` | `loadRoom()`, the loader that makes a room from its packed files. |
| `src/engine/room/info.ts` | The types of `scene.json`, of the words of a room and of the values that the loader uses. |
| `src/engine/room/model.ts` | The first room request, the model that the loader selects and the `.glb.gz` files. |
| `src/engine/room/phases.ts` | The angle of the sky and the three phases of the orrery. |
| `src/engine/room/textures.ts` | The order of texture requests and the layers that the room uses. |
| `src/engine/room/bundles.ts` | The parts of each KTX2 texture in the files that the requests share. |
| `src/engine/room/streaming.ts` | The adaptive quality of the textures and the setting that the visitor selects. |
| `src/engine/room/uploads.ts` | The parts of textures that go to the GPU in each frame. |
| `src/engine/room/lamps.ts` | The lamps that each mesh can see, and the lamps for each part of the room. |
| `src/engine/room/materials.ts` | The materials of a room, with one builder for each type. |
| `src/engine/room/sky.ts` | The sky, the sun and the effects of light in the room, with the points that `Math.random` gives for them. |
| `src/engine/room/graph.ts` | The scene graph of a room and the things in the room. |
| `src/engine/room/showcase.ts` | The limits of the camera for each exhibit in Fabrication. |
| `src/engine/room/displays.ts` | The camera positions and the points for the marks on the four models. |
| `src/engine/room/clock-view.ts` | The camera path and the part of the clock in view at 21 points on the path. |
| `src/engine/room/occlusion.ts` | The camera and the position of the frame around the clock. |
| `src/engine/room/picks.ts` | The picks of a room, with one function for each type. |
| `src/engine/room/frame.ts` | The work of a room for each frame. |
| `src/engine/screens.ts`, `src/engine/hologram.ts`, `src/engine/routemap.ts` | The cover loader, the hologram and the route map. |
| `src/engine/library.ts` | The covers and the catalogue in the Library. |
| `src/engine/room/navigation-models.ts` | The orrery and the models in Navigation. |
| `src/engine/room/eyepiece.ts` | The image of Earth in the telescope and the controls for the lens. |
| `src/engine/opening/assembly.ts` | The assembly of the project list. |
| `src/engine/post.ts` | The image passes after the render. |
| `src/engine/lighting.ts` | The effects of light after the render: the sun shafts, the depth haze, the streaks and the lens. |
| `src/app/shell/lobby.ts` | `window.__lobby` with the state of the display that the tests read. |
| `src/engine/comms.ts` | The field of Comms, the image of each link and the place of each link on the screen. |
| `src/engine/kit/` | The functions that the other scripts share, in `index.ts`, `canvas.ts`, `motion.ts` and `view.ts`. |
| `src/content/locations.ts` | The code, name and path of each cabin. |
| `src/content/experiments.ts` | The results of the tests for `Detection` and `Local AI` and the sequence for `Homelab`. |
| `src/content/reader.js` | The menu, the images and the check for WebMCP. |
| `src/content/navigation.ts`, `src/content/scroll.ts` | The keys for the menu, tabs and controls, and the motion of the lists. |
| `src/content/portfolio.ts` | [The tools for agents](agent-tools.md#webmcp) that read the public pages. |
| `src/content/load.js` | The requests for `content.json` and for the posts, the projects and the profile. `src/main.js` sends them while the station code loads. |
| `src/content/site.js` | The function that fills the rooms from the data: the placards, the route stops and the shelves of the Library. |
| `src/engine/reader3d.ts` | The reader in the 3D station: the READ glyph, the reader panel, its light and the place of `#reader` on the screen. |
| `src/engine/opening/scan.ts`, `receive.ts`, `unfold.ts` | The three ways that a thing opens for the reader. |
| `src/engine/types-f4c.d.ts` | The types of the reader and of the three ways that a thing opens. |
| `src/styles/tokens.css` | The CSS properties of the site that the other style sheets use: the colors, the edge and the text. |
| `src/styles/base.css` | The styles of the shell: the root elements and the canvas `#scene`. |
| `src/styles/cover.css` | The styles of `#loader`, of the notice `#nogl` over the station, and of the cover on a page that a visitor reads. |
| `src/styles/post.css` | The styles of an article and of a list of articles, in the reader and on a plain page. |
| `src/styles/page.css` | The styles of the pages that a visitor reads outside the 3D rooms. |
| `src/styles/reader-nav.css` | The styles of `#pagenav` and the menu for small screens. |
| `src/styles/home.css` | The first view of the station and the sections of the home page. |
| `src/styles/directory.css` | The dialog, the buttons for it and the quality controls. |
| `src/styles/hud.css` | The styles of `#hud`: the nav, the hero, the facts and the hint. |
| `src/styles/bar.css` | The styles of `#inspectbar`: the name, the tour, the ways and READ. |
| `src/styles/station-card.css` | The sizes and positions of `.station-data` and `.station-stops`. |
| `src/styles/clock.css` | The styles of the dialog and the frame around the clock. |
| `src/styles/trials.css` | The styles of `#experiment` and of the marks on the models in Fabrication. |
| `src/styles/picks.css` | The styles of `#lock`, `#cue` and the buttons over the picks. |
| `src/styles/reader.css` | The styles of `#reader` and of the note that the reader shows after it copies code. |
| `src/styles/contact.css` | The styles of `section#comms` and its links. |
| `src/styles/demo.css` | The styles of the demo of the page layer and of its control. |
| `src/pages/blueprint.html` | The local review of the original station. See [the review pages](review-pages.md). |
| `vite.config.ts`, `package.json`, `pnpm-lock.yaml` | The configuration of Vite, the scripts of pnpm and the versions of the packages. |

## Images of Earth

The images of Earth come from two NASA images, which are in the public domain.

`blender/textures_dl/README.txt` gives the sources.
