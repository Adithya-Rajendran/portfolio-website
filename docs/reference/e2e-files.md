---
type: reference
title: The Playwright tests
depends: [docs/reference/e2e-map.md, docs/reference/visitor-controls.md]
---
# The Playwright tests

This reference gives the files of the Playwright tests in `tests/e2e/`, which use `@playwright/test` 1.65.1.

[The test map](e2e-map.md) gives the browser scripts that these tests replace.

## Test runs

| Command | Checks |
|---|---|
| `pnpm qa:first` | The first 57 checks on the local site. |
| `pnpm qa:first --live` | The same checks on the public site. |
| `pnpm test:e2e` | All local browser tests. |
| `node tests/e2e/run.mjs --qa` | The same checks as `pnpm qa` with the packages in `node_modules/`. |
| `pnpm qa` | The browser tests, `pnpm test:qa` and the six rooms with `--quick`. |
| `pnpm qa --full` | The local checks, eight screen sizes and a full turn in each room for each setting on `desktop` and `phone`. |
| `pnpm qa:live` | The public browser tests without `devgate.spec.ts`, `hostile.spec.ts` and `plaincheck.spec.ts`. |
| `pnpm qa:360 --help` | The list of commands for `.qa360/`. |
| `pnpm qa:assets` | A check of `dist/` for test files, reports and test code in the site. |

The first run uses `--workers=2` and `--retries=0`.

| Spec | Projects | Checks in each project | Total |
|---|---|---|---|
| `holograms.spec.ts` | All five | 6 | 30 |
| `pagelayer.spec.ts` | `desktop`, `phone`, `reduced` | 9 | 27 |

The other runs start only if each of the 57 checks passes one time.

All other specs go to the `parallel`, `engines` and `timing` runs.

The last two runs use one worker each.

The local results go to `test-results/<run>/qa-results.json` and `playwright-report/<run>/`.

The public results use `live/<run>/` under each directory.

The JSON files give the first result, the last result and the number of runs of each test.

The commands `pnpm qa` and `pnpm qa:live` compare the results with the full list of tests.

The file `qa-summary.json` gives the counts and the test IDs in `missing`, `extra` and `duplicate`.

The public checks compare files with the local build.

Errors from the external report service go to `notes` in the JSON file.

After a `503` for a `prefetch` request, `pnpm qa:live` checks the same file with a standard request for status `200`.

## Projects

The table gives the specs that Playwright finds for each project.

Some tests in a spec run only in one project.

| Project | Default viewport | Browser | Tests |
|---|---|---|---|
| `desktop` | 1280 × 720 | Chromium with the GPU flags | All specs |
| `phone` | 390 × 844, with `hasTouch: true` and `isMobile: true` | Chromium with the GPU flags | All except the files in the list below |
| `reduced` | 1280 × 720, with `reducedMotion: 'reduce'` | Chromium with the GPU flags | All except the files in the list below |
| `smoke-firefox` | 1280 × 720 | Firefox | `holograms.spec.ts`, `interactions.spec.ts`, `keyboard.spec.ts` and `view.spec.ts` |
| `smoke-webkit` | 1280 × 720 | WebKit | The same specs as Firefox |

`keyboard.spec.ts` uses a viewport of 1280 × 720 in each browser.

The projects `phone` and `reduced` do not use these files.

- `errs.spec.ts`, `endpoints.spec.ts` and `keyboard.spec.ts`
- `page.spec.ts`, `plaincheck.spec.ts`, `plainpage.spec.ts` and `view.spec.ts`

## Files

| File | Contents |
|---|---|
| `tests/e2e/playwright.config.ts` | The projects. |
| `tests/e2e/serve.mjs` | A static HTTP server for `SITE_DIR` (by default `dist/`) on the loopback address, port `${PORT:-8080}`. For `/assets/*`, it uses `ASSETS`, then `<site_dir>/assets`, then the main checkout from `git rev-parse --git-common-dir`. If a request for HTML has no file, the server gives `404.html` with status `404`. |
| `tests/e2e/run.mjs` | The commands for the local site and the public site. |
| `tests/e2e/suite.mjs` | The order of tests, the counts and the list of specs. |
| `tests/e2e/reporter.mjs` | The results of each run and the check of the first 57 results. |
| `tests/e2e/fixtures/events.ts` | The checks of requests, file contents and browser errors. |
| `tests/e2e/fixtures/navigation.ts` | The room, focus and file checks when the browser stops a request. |
| `tests/e2e/fixtures/measure.ts` and `geometry.ts` | The clock and the Three.js tools for the public tests. |
| `tests/e2e/specs/keyboard.spec.ts` | The keyboard tests in Chromium with `slowMo` at 0 and 28 ms, and the tests in WebKit and Firefox. |
| `tests/e2e/fixtures/site.ts` | The loaders of the data of the site (`/portfolio/index.json`, `/profile.json`, `/content.json`, `/blog/index.json`), the profile fixture, the error collector, and the `addInitScript` helpers `canvasSpyInitScript`, `waysRecorderInitScript` and `frameGateInitScript`. |
| `tests/e2e/pages/station.ts` | `StationPage` and `ReaderPage`, around the `window.__lobby` hooks, with raycasts, the boxes of the glyph after it settles, frame checks, the frame gate and pen pointer helpers. |
| `tests/e2e/helpers/browser.ts` | The flags of Chromium, `viewPath()` for the modes of the site, the controls for touch, the links to the rooms and the checks of the markers. |
| `tests/e2e/helpers/kit.ts` | The list of checks and the functions of the specs that replace the browser scripts. |
| `tests/e2e/helpers/plaincheck.ts` | The checks of the DOM, of accessibility, of contrast and of overflow for the pages without JavaScript or WebGL. |
| `tests/e2e/specs/endpoints.spec.ts` | The static endpoints, `404` for the test tools and reports, and the AVIF and WebP files for rooms and exhibits. |
| `tests/e2e/specs/cover.spec.ts` | The first view, `2D view`, and the standard pages after a failure of WebGL 2 or the station code. |
| `tests/e2e/specs/orbit.spec.ts` | The exterior, a drag or a touch, the room links, `Inspect in 3D` and the path from a marker to an article. |
| `tests/e2e/specs/doors.spec.ts` | The doors, the tour and a check of [the hologram](visitor-controls.md#the-hologram-in-the-atrium) with the data of the study. |
| `tests/e2e/specs/plans.spec.ts` | The drawings, downloads, controls of the study and 3D view of the assembly. |
| `tests/e2e/specs/arrival.spec.ts` | Room changes, links to jobs and schools, the first article and the position in the text after exit from 3D. |
| `tests/e2e/specs/notes.spec.ts` | The first list of notes and the link to the standard page if the index cannot load. |
| `tests/e2e/specs/holograms.spec.ts` | The position, keys and motion of the lists of notes and rooms. |
| `tests/e2e/specs/interactions.spec.ts` | The open book, the reader and a click outside a dialog. |
| `tests/e2e/specs/plan-return.spec.ts` | A click at the edge of the station page after a visit from each room or from a standard page. |
| `tests/e2e/specs/responsive.spec.ts` | Project links, project images, the drawing list and the six room links at different screen sizes. |
| `tests/e2e/specs/story.spec.ts` | The return from a project or a test to the article, the exhibit or the room. |
| `tests/e2e/specs/clock.spec.ts` | The two views of the clock, the shelf images and the results of each test. |
| `tests/e2e/specs/trials.spec.ts` | The other four examples in [the tour of Fabrication](visitor-controls.md#the-tour-in-fabrication), the marks on each model and the links to articles. |
| `tests/e2e/specs/pagelayer.spec.ts` | The parts of the page layer that load before the room, after the first frame and when the visitor selects a pick. |

## Environment variables

| Variable | Use |
|---|---|
| `FIREFOX_WEBGL` | With `FIREFOX_WEBGL=1`, Firefox uses `webgl.force-enabled`. |
| `SOFT` | With `SOFT=1`, Chromium uses `--disable-gpu-compositing --use-angle=swiftshader --enable-unsafe-swiftshader` in place of the GPU flags. |
| `TMPDIR` | Chromium profiles and Playwright artifacts go to `TMPDIR`, by default `/tmp`. If `/tmp` is a small `tmpfs`, set `TMPDIR` to a file system with more free bytes, not under `/tmp`. |
| `ASSETS` | The packed rooms. `tests/e2e/serve.mjs` uses the `public/assets` of the main checkout without it. |
| `ORIGIN` | The address of a server that runs. The public tests use `SITE` by default and accept only an `HTTPS` address without a path or a query. |
| `PORT` | The port of `tests/e2e/serve.mjs`. The default is 8080. |
| `DISPLAY` | With `DISPLAY`, `smoke-firefox` runs with a window (`xvfb-run` in the Docker image of CI), so Firefox on Linux can start WebGL2. |
| `PLAYWRIGHT_OUTPUT_DIR`, `PLAYWRIGHT_HTML_REPORT` | The output paths, for a `/repo` mount that does not permit writes in the Docker image of CI. |

- `smoke-firefox` and `smoke-webkit` use the Firefox and WebKit browsers of Playwright (`pnpm exec playwright install firefox webkit`), or the Docker image `mcr.microsoft.com/playwright:v1.65.1-noble`.
- In the local Firefox tests, `view.spec.ts` opens the Atrium at `/?tier=1&scale=0.5&view=3d`.
- In WebKit, Chromium and the public Firefox tests, the same spec opens `/?view=3d`.
- The spec checks the full view of the Atrium at 960 × 540 in all three browsers.

## The memory spec

`tests/e2e/specs/memory.spec.ts` runs only in the project `desktop`.

| Item | Value |
|---|---|
| `Playwright` trace | `off` for this spec |
| One round | The links in `All rooms` to `about`, `projects`, `experience`, `writing` and `comms`, then to `lobby` |
| Number of rounds | 6 |
| Before each sample | The spec waits until the room has all its textures, then it calls `HeapProfiler.collectGarbage` 4 times |
| Samples | One in `lobby` before round 1, and one after each return to `lobby` |
| Values of a sample | `JSHeapUsedSize`, `Nodes` and `JSEventListeners` from `Performance.getMetrics`, `geometries` and `textures` from `renderer.info.memory`, the number of shader programs in `renderer.info.programs`, the number of calls to `linkProgram`, and the number of materials in the scene with `userData.retired` |

| Check | Limit |
|---|---|
| `JSHeapUsedSize` of round 6 | A maximum of 15% more than round 2 |
| `Nodes` of rounds 2 to 6 | Not more than round 2 |
| `JSEventListeners` of rounds 2 to 6 | Not more than round 2 |
| `geometries` of each round | Equal to the sample before round 1 |
| `textures` of each round | The same number as before round 1 without the textures for the light effects in each sample |
| Shader programs of rounds 2 to 6 | Not more than round 2, and a maximum of 256 |
| Calls to `linkProgram` in rounds 2 to 6 | 0 |
| Materials in the scene with `userData.retired` | 0 |

- The spec writes the values of each sample to the log, and it attaches them to the result as `memory.json`.
