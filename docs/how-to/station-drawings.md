---
type: how-to
title: Make the station drawings and CAD files
depends: [docs/reference/station-model.md]
---
# Make the station drawings and CAD files

Use this guide after a change to the design or the geometry of a room.

## Prerequisites

- The bake files of all six rooms in `assets-src/` agree with the current design.
- The checkout has the packages for `pnpm build`.
- Python has the packages `numpy`, `shapely` version 2, `cairocffi`, `cairosvg`, `pymupdf`, `ezdxf` and `cadquery-ocp`.
- Python can load `arcadia_tools.arrangement` from the `arcadia-tools` package.
- The machine has `Cairo` and the fonts `DejaVu Sans` and `DejaVu Sans Mono`.

## Steps

1. Write the data of the model from `station/design.json`.
   ```sh
   python3 station/model.py --write
   ```
2. Check the clearances of the assembly with the meshes of the rooms.
   ```sh
   python3 station/check.py --write
   ```
3. Make a preview of the full station and the Atrium in `blender/out/proof/`.
   ```sh
   python3 station/sheets.py --cache blender/out/edges --proof blender/out/proof --screen 101 201
   ```
4. Compare each PNG from the PDF with its `-screen.png` from the SVG.
5. Make the main set of drawings.
   ```sh
   python3 station/sheets.py --cache blender/out/edges
   ```
6. Make the drawings for the crew with the same cache of edges.
   ```sh
   python3 station/habitat.py --cache blender/out/edges
   ```
7. Make the DXF files for the views of the rooms and the station.
   ```sh
   python3 station/exchange2d.py --cache blender/out/edges
   ```
8. Make the STEP file with its list of parts.
   ```sh
   python3 station/exchange.py
   ```
9. Run the site build with the new files.
   ```sh
   pnpm build
   ```

## Verification

- [The station model and drawings](../reference/station-model.md) give the file names and the limits of the checks.
- Each line for a drawing from `sheets.py` or `habitat.py` shows `0 warnings`.
- The count after `Verified solids` agrees with `Body count` from `check.py`.
- The drawing links at `/station/` open the correct views.

## Troubleshooting

- To make all the drawings again after a change, use `python3 station/habitat.py --all --cache blender/out/edges`.
- For an error in the position of a door, compare `entry` in the design with `doors[0].c` in `scene.json`.
- For a change to the view of one room, use `--proof` with its drawing number before the full run.
