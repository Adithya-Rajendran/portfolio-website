---
type: how-to
title: Bake a room
depends: [docs/reference/bake-runners.md, docs/reference/room-files.md]
---
# Bake a room

Use this guide to make, bake and pack one room on a Linux machine with Blender 5.0.1.
The example is the Lounge, `about`.

## Prerequisites

- The machine has [the tools for the bake](../reference/bake-runners.md#local-machine).
- The shell has the path to `arcadia-tools` in `PYTHONPATH`.

## Steps

1. Set the Cycles device for this machine.
   ```sh
   export LOBBY_DEVICE=OPTIX
   ```
2. Make the Blender scene with the checks for the routes and faces.
   ```sh
   BLENDER="$PWD/blender/run.sh" python3 blender/production.py build about
   ```
3. Render the reflection probe.
   ```sh
   blender/run.sh -b blender/about.blend --python-exit-code 2 -P blender/reflection_probe.py
   ```
4. Render the backdrop of the window, only for a room with a window.
   ```sh
   blender/run.sh -b blender/about.blend --python-exit-code 2 -P blender/backdrop.py -- 4096
   ```
5. Render the image for the telescope in the Lounge.
   ```sh
   blender/run.sh -b blender/about.blend --python-exit-code 2 -P blender/backdrop.py -- 4096 eyepiece
   ```
6. Bake the light of the room.
   ```sh
   blender/run.sh -b blender/about.blend --python-exit-code 2 -P blender/bake.py -- 1.0 192
   ```
7. Make the models of the parts that move.
   ```sh
   python3 blender/survey.py about
   ```
8. Pack the room.
   ```sh
   python3 tools/pack.py about
   ```

## Verification

- `tools/pack.py` writes [the room files](../reference/room-files.md) of the room, and it shows no error.

## Troubleshooting

- If `tools/pack.py` refuses the room because of faces that overlap, run `python3 tools/geomcheck.py about` to list them.
- If `tools/pack.py` reports a problem with the [boxes for the room](../reference/room-files.md#geometry-of-the-library-and-fabrication), install the site packages.
  ```sh
  pnpm install --frozen-lockfile
  ```
- To make the boxes for the Library again, run this command.
  ```sh
  python3 tools/pack.py --visibility writing
  ```
- For Fabrication, use this command.
  ```sh
  python3 tools/pack.py --visibility projects
  ```

## Additional resources

- [The bake runners](../reference/bake-runners.md#phases) also give commands for Windows and ARM64 machines.
