---
type: explanation
title: The view from orbit
depends: [docs/reference/station-model.md, docs/how-to/render-exterior.md, docs/reference/room-files.md]
---
# The view from orbit

The view at `/?view=orbit` shows the full station and the work of the owner on one page.
It starts with the same image as the standard home page.
It uses `zenith` at a width of 819 px or less and `portal` above that width.
The camera of each image also gives the first view of the model.

The scripts for [the exterior](../how-to/render-exterior.md) make the parts of the model and the positions in `src/flight/frames.json` together.
The home page uses these positions to put links at the cabins before the browser runs the scripts.
When the camera moves, `src/flight/camera.ts` gives new positions for the links.

## From the image to the model

The standard home page keeps the image until the visitor selects `Orbit in 3D`.
The browser keeps the first image with `Save-Data` or reduced motion.
The same applies without WebGL 2 or `DecompressionStream`.
The links work in the image and in the 3D view.

With 3D, `src/flight/main.ts` loads the sky without the station and the file `/flight/approach.arc` together.
The file holds the positions of parts that share geometry, their materials and the effect of the baked shadows.
The browser makes the geometry once for all copies of a part.
This keeps the file small and the GPU can draw many parts together.

The view from orbit shows `18%` of the speed of spin in [the study](../reference/station-model.md).
The camera follows rotor `A` so the three links keep their positions on the cabins during the spin.
From this camera, rotor `B` turns two times as fast as the spine.
The view stops while a link on the station has focus or the pointer.

## Changes of quality

The view uses the quality that the visitor selects for [the room files](../reference/room-files.md#texture-quality).
The browser reads `arcadia.quality` at the start of the view.
The full exterior model is `/flight/orbital.arc`.

With `Auto`, the page measures frame time and checks the speed of the network before it loads this file.
With `Performance`, the page keeps the first model.
With `Balanced` or `Quality`, the page requests the full model after the first model loads.
Only `Auto` and `Quality` add a shadow map to the full view.

If the frame time increases too much, the view first removes the shadow map and then decreases the resolution.
With `Auto`, the view can return to the first model.
The first model can stop after two frames of more than 160 ms each.
The visitor can move the camera or start the motion again.
When the view goes out of the window or the tab hides, the page stops the work on frames.

A change of the size of the canvas removes the last image.
The page waits for the GPU before it changes the size and draws the next frame.
This keeps the station in view when the width of the window changes.
