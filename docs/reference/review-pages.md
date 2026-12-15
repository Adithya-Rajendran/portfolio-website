---
type: reference
title: The review pages and the data files
depends: [docs/reference/lighting-checks.md, docs/reference/station-model.md]
---
# The review pages and the data files

This reference gives the pages for developers and the data files that they read.

`public/.assetsignore` keeps these pages and their scripts in `/app/review/` out of the deployed site, but the previews and the test server serve them.

## Pages

| Page | Source | Contents |
|---|---|---|
| `/blueprint.html` | `src/pages/blueprint.html`, `src/pages/blueprint.js` | The original model with four rings for local review. A fragment selects a room, for example `/blueprint.html#about`. |
| `/asset-catalogue/parts.html` | `tools/scene-parts.py` | The parts inspector: each Blender object of each room before the bake, by builder, and the parts that move in the browser. |
| `/asset-catalogue/` | `tools/asset-catalogue.py` | The gallery of the models that the rooms share, from renders of their Blender studios. |
| `/lighting-review/` | `tools/finish-gallery.py` | Views of the packed rooms from the browser, the poses of the inspect views and two short films. |
| `/asset.html` | `src/pages/asset.html`, `src/pages/asset.js` | One live asset alone, for work on it, for example `asset.html?asset=drone&open=1`. |

The public page `/station/` shows [the current model and drawings](station-model.md).

The gallery shows renders from Blender.

The gallery is not evidence of the texture resolution or the shading in the browser.

## Data files

The files in this table record the rooms of a review.

A change to the model or a new bake does not change these files.

`docs/finish-evidence.json` gives the source version and the GPU for its measurements.

| File | Contents | Tool that writes it |
|---|---|---|
| `docs/scene-parts.tsv` | The totals of the objects of each room. | `tools/scene-parts.py` |
| `docs/asset-placements.tsv` | Each builder and the rooms that call it. | `tools/asset-inventory.py` |
| `docs/room-motion.json` | The parts that move, from the source code: shader effects and assemblies that only three.js makes. | Review of the source |
| `docs/motion-sample.jsonl` | A record of the nodes that move in the packed rooms. | `tools/docker/motion-audit.mjs` |
| `docs/finish-evidence.json` | The measured results of the lighting checks, with the p95 values and the draw counts. | None. A person records the results of [the lighting checks](lighting-checks.md). |
