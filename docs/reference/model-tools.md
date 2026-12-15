---
type: reference
title: The model tools
depends: []
---
# The model tools

This reference gives the tools that render the builders, compare builds of a room and check the views of a model.

## Review of the builders

- `python3 tools/review-models.py --list` lists the canonical studios.
- The argument `--catalogue` selects the families in `docs/asset-placements.tsv` at 576 by 432 pixels.
- `python3 tools/review-models.py telescope closed_book` renders only these families. Two views of each family go into `blender/out/model-review/`.

## Compare two builds

- The command `blender/run.sh -b --python-exit-code 2 -P blender/compare_rooms.py -- /before/ROOM.blend /after/ROOM.blend` compares two builds of a room.
- The two builds must use the same Blender version.
- The command compares the mesh positions, the polygons, the materials, the UVs and the tags.
- The command also compares the lamps, and the camera and pick data.
- The command compares the faces of the UV spheres outside the room without their order.
- Blender does not make the faces of a UV sphere in the same order each time.

## The clock in Fabrication

- `node tools/clock-visibility.mjs` checks the values for the two views of `Find the clock` and the path between them.
- The default file is `assets-src/projects/room.glb`.
- `node tools/clock-visibility.mjs <file>` uses a different `.glb` file.
- The script checks 21 camera positions at 1280 × 720 and at 320 × 800.
- At each position, the script counts the pixels of the clock alone and the pixels of the clock in view in the room.
- The part of the clock in view is `100 × (second count / first count)` in %.
- The script writes both lists and checks each one against `clockVisible` in `src/engine/room/clock-view.ts`.
- The room uses the values on each side of the camera position to show the part of the clock in view between two points.
