---
type: how-to
title: Render the images of a room
depends: [docs/how-to/bake-room.md, docs/how-to/robots.md, docs/reference/bake-runners.md, docs/reference/rooms.md]
---
# Render the images of a room

Use this guide for the three room images and the close views of the exhibits in Fabrication.

## Prerequisites

- [The bake of the room](bake-room.md) gave the current `.blend` file.
- All six rooms have packed files in `public/assets/`.
- The [render machine](../reference/bake-runners.md#render-jobs) has Blender with OptiX.
- The local machine has the site packages, Chromium for Playwright and the [robot models](robots.md).
- The environment has the SSH settings for the render machine.
- The work directory has no files with this run name.

## Steps

1. Make the pages from the current content.
   ```sh
   pnpm pages --home --shell index.html --out public
   ```
2. Make the images of the catalogue and the models.
   ```sh
   node blender/panels.mjs blender/out/panels blender
   ```
3. Write the camera positions for the exhibits.
   ```sh
   node blender/inspections.mjs > blender/out/panels/inspections.json
   ```
4. Make the archive for the render machine.
   ```sh
   python3 blender/production.py stage projects --tasks stills,studies --tag bay01
   ```
5. Run the jobs on the render machine.
   ```sh
   python3 blender/production.py submit --tag bay01
   ```
6. Download the images of the room.
   ```sh
   python3 blender/production.py collect --tag bay01
   ```
7. Make the files for the browser.
   ```sh
   for file in blender/out/deliver/bay01/review/*.png; do
     node blender/encode.mjs "$(dirname "$file")" "$(basename "$file" .png)" || exit 1
   done
   ```

## Verification

- `public/arrival/` has an AVIF file and a WebP file for each size of each view.
- The image at `/portfolio/?view=read` shows a model of the station and four test areas.

## Next steps

- For the other [rooms](../reference/rooms.md), use the identifier of the room in place of `projects`.
- Use only `stills` for these rooms.
- Do not run step 3 for these rooms.
