---
type: how-to
title: Make the service robots
depends: [docs/reference/bake-runners.md]
---
# Make the service robots

Use this guide when a part of a robot or its motion changes.

## Prerequisites

- The local machine has [the tools for Blender](../reference/bake-runners.md#local-machine).
- The shell uses Python 3.11 or a later version.
- The `arcadia-tools` repository is next to the site directory.

## Steps

1. Set the directory of the Python package.
   ```sh
   export PYTHONPATH="$(cd ../arcadia-tools && pwd)"
   ```
2. Select Blender for the local checks.
   ```sh
   export BLENDER="$PWD/blender/run.sh"
   ```
3. Check the range of each joint.
   ```sh
   python3 blender/robots/check.py
   ```
4. Make both sizes of each model.
   ```sh
   python3 blender/robots/build.py blender/out/robots blender/out/panels
   ```
5. Check the clearance of the camera.
   ```sh
   pnpm exec vitest run src/engine/room/flyby.test.ts src/engine/room/orrery.test.ts src/engine/room/attention.test.ts
   ```

## Verification

- `gantry` stops at two positions on the glass.
- `caliper` keeps the ends of the arms together at each joint.
- `indexer` moves to each of the 36 labels on the right side of the Library.
- `public/machines/` has six files.
- `src/engine/room/machines.json` gives the file name and position of each robot.
- `blender/out/panels/` has the full model of each robot for Cycles.
