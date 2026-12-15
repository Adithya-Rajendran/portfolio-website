---
type: reference
title: The files and tools for agents
depends: []
---
# The files and tools for agents

This reference gives the public files and the tools that read the portfolio and calculate results in the browser.

## Files

| Path | Contents |
|---|---|
| `/llms.txt` | Links to the files of the site, the profile, posts, projects, résumé and station design. |
| `/index.md` | The profile, projects and posts of the home page. |
| `/station/index.md` | The design study with links to the drawings and the model data. |
| `/<path>/index.md` | The text of a page with a link to the original page. |
| `/llms-full.txt` | The Markdown of all pages with a line `---` between pages. |
| `/pages.json` | A list of all pages with `path`, `url`, `kind`, `title` and `markdown` for each page. |

- The values of `kind` are `home`, `page`, `post`, `project`, `blog` and `portfolio`.
- The `experiment` field of a project with a demo or the station design gives the tool name, type of evidence, limits and results.
- The field `evidence` gives the source of a result.
- The files include only the content that the generator publishes.
- The server can send all these files without a script in the browser.

## WebMCP

- `src/content/reader.js` checks for `document.modelContext.registerTool` on the pages of the portfolio and at `/station/`.
- If the browser has this function, the page loads `src/content/portfolio.ts` and `content.json`.
- The tools are available only if `agent.enabled` in `content.json` is `true`.
- The first call of a tool requests `/pages.json` and all tools use the same copy.
- If the request fails, a new call can start a new request.
- Each tool has `readOnlyHint: true` and `untrustedContentHint: true`.

### `search_portfolio`

| Field | Value |
|---|---|
| `query` | A string of 160 characters or less. |
| `results` | A list of items with `title`, `kind`, `path`, `url` and, for a search with words, `excerpt`. |

- Without a search word, the result gives all pages.
- A search for `active projects` or `completed projects` uses the `status` in each project record.
- A search for `interactive demos` gives the projects with a 3D demo.
- For these projects, the result and the record in `pages.json` have a `demo` field.
- This field gives the button text in `label` and a link to the demo in `url`.
- With words, the result gives a maximum of eight pages in order of points.
- If the search has the name on the home page and other words, it uses only the other words.
- Each word must agree with a word in the page, its title, path, type or list of key words.
- The search also uses other forms of some words.
- A search for `CV` can find a résumé.
- The link to the next post or project has no effect on the search.
- A word in the title gives more points than a word only in the body.
- The search does not use the case of a letter.

### `read_portfolio_page`

- The field `path` is a string of 512 characters or less.
- Without `path`, the tool uses the path and query of the current page.
- The path or URL must give a page in `pages.json`.
- A link to a section, `index.md` or `index.html` gives the full page.
- A link to a project model in the fabrication bay gives the page of the project.
- The tool gives the item with its Markdown or an object with `error` for a page that it cannot find.
- The tool does not request a URL that an agent gives it.

### Project tests

- Each call starts with the initial state and keeps the page and the 3D view in their current state.
- The result includes the page URL in `source`, the type of evidence in `evidence` and the limits in `scope`.
- The tool gives an object with `error` for an incorrect value or a test that the public files do not include.

| Tool | Fields | Result |
|---|---|---|
| `inspect_clock_view` | `cameraPercent` from 0 to 100 in steps of 1. | `visiblePercent` gives the part of the object that the camera can see in the 3D model. |
| `compare_detector_settings` | `nms` is `single` or `multi`. | The result gives `ap`, the difference from `nmsFreeAP` and the limits in `paired95IntervalsAP`. |
| `query_coding_benchmarks` | A call can have `model`, `engine`, `minFixes` and `sortBy`. | Each item gives the number of fixes, time, GPU energy and minimum free memory for one configuration. |
| `simulate_homelab` | `sequence` is a list of up to three items from `3 Pis`, `Juju` and `OpenStack`. | The result gives the effect of each step, the number of active machines and the next step. |

- In the result of `inspect_clock_view`, the value of `cameraPercent` changes the 3D view only.
- `shelfResults.pilot` gives the results for 12 images from a camera in one position.
- `visibleClockPhotos` gives the number of images that show the clock.
- `visibleClockDetections` and `visibleClockVerifications` give the number of correct results for that clock in those images.
- `shelfResults.note` and `shelfResults.report` give the paths to the field note and the PDF of the project.
- `shelfResults.twins` gives the number of pairs of equal images for each model of the shelf.
- `shelfResults.retests` gives the errors before and after a check of the camera position for two sets of views.
- The search for a configuration uses the full name of the model or the engine.
- The default order is `medianMinutesPerTask`, with the minimum time first.
- The other values of `sortBy` are `totalGpuWh`, `fixes` and `minimumFreeGiB`.
- The first item has the minimum energy, the maximum number of fixes or the maximum free memory.
- A complete start sequence adds `rebuild` with the failure of one machine and the result of each check.
- The test of the sequence does not connect to a machine.

### `calculate_station`

The tool uses the same calculation as the controls at `/station/#systems`.

| Field | Value |
|---|---|
| `rpm` | 0 to 3 in steps of 0.05. |
| `extraKW` | 0 to 750 in steps of 5. |
| `sinkK` | 210 to 290 in steps of 1. |
| `wingOut` | The value `true` removes one solar wing from the calculation. |
| `radiatorOut` | The value `true` removes one radiator from the calculation. |

- Without fields, the tool gives the results for the design speed and the initial load.
- The result gives `rotation`, `loadKW`, `maximumLoadKW` and the limits for energy, the battery and heat.
- For each limit, `delta` gives the difference between `capacity` and `used` in the unit that `unit` gives.
- The station record in `pages.json` includes `nominal` and `wingLossExample`.
