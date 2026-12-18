---
type: reference
title: The room files
depends: [docs/reference/scene-json.md]
---
# The room files

This reference gives the files that `tools/pack.py` makes in `public/assets/<room>/` from the bake files in `assets-src/<room>/`.

## Files

| File | Contents |
|---|---|
| [`scene.json`](scene-json.md) | The cameras, doors, things and texture data of the room. |
| `room.glb` | The full geometry of the room. |
| `mobile.glb` | The small model of the room. |
| `room.glb.gz`, `mobile.glb.gz` | A copy of each model in `gzip` format. |
| `tex/stream-<n>.ktx2` | Parts of KTX2 textures at one quality level. |
| `tex/probe_c.ktx2` | All levels of the probe, if the room has a probe. |
| `tex/eyepiece.webp` | The 2560 by 2560 view of Earth for the telescope in the Lounge. |

## Texture size

The table gives the maximum width and height in pixels for the first two levels of quality.

| Texture | `economy` | `balanced` |
|---|---|---|
| Baked light | 512 | 1024 |
| Surface color on the pages of the book in the lounge (`about/folio_a`) | 512 | 1024 |
| All other surface colors (`_a`) | 256 | 1024 |
| Other surface properties (`_f`) | 256 | 512 |
| Sky layers | 256 | 512 |
| Backdrop | 1024 | 2048 |

- At `ultra`, each texture has its full resolution.
- When a texture has more levels, the loader starts at the first size and changes to the new size over time.
- The time is `(220 + 140 * n) ms` for `n` new levels. Each frame can change the time by up to `50 ms`.
- The pages in About have one color map of 2048 by 2048 pixels.
- The six sky layers for the pages give only the light on the paper.
- The pack tool keeps one copy of each byte of a texture.
- Each sky angle has a different group of files.
- A file with more than one texture part has a maximum size of 768 KB.

## Texture format

The pack tool gives the value `basis-lz` or `uastc` to `ktx create --encode`.

- The pack tool uses `basis-lz` for surface properties and for the light on the pages in About.
- The tool also uses `basis-lz` for most sky layers in the Atrium, About, Writing and Contact.
- In About, the sky layers in `archL`, `archR`, `archC`, `back` and `props` use `uastc`.
- In the Atrium, all layers in `archC` use `uastc`.
- All other light maps and the reflection probes use `uastc`.

## Texture quality

| `Graphics` | Value in `arcadia.quality` | Room view |
| --- | --- | --- |
| `Auto` | `auto` | The browser selects the textures for the device and network. |
| `Performance` | `economy` | Small textures and a maximum of `810 000` pixels on a computer or `720 000` pixels on small screens. |
| `Balanced` | `balanced` | Textures up to `balanced` and up to the resolution of the screen. |
| `Quality` | `ultra` | Full textures, reflections at high resolution and up to four scene pixels for each screen pixel. |

With `Quality` on a `3840 × 2160` screen, the renderer can draw the scene at `4800 × 2700`.

This change depends on the measured GPU time and a minimum of `8 GB` of device memory.

The renderer can decrease the resolution at each level if the frame time increases too much.

- The loader first reads the `economy` parts and the layers for the first view.
- On a slow network, `auto` and `economy` can show the room before the loader reads all these parts.
- For this first view, the maximum size is 256 pixels for `archL`, `archR`, `archC`, `back` and `foliage`. The maximum for `backdrop` is 512 pixels.
- The loader reads the other bytes for `economy` after the first view. The size of the full texture does not change.
- The textures for surface properties can start at 128 pixels in all six rooms.
- The first size for `floorN` and `floorF` is 256 pixels outside Navigation.
- `props` can start at 256 pixels in the Atrium, the Library and Fabrication.
- After the cover goes away, the loader reads the other layers that the room uses.
- The loader gives the next level first to surfaces at the center of the view.
- When the visitor selects a model in Projects, its surfaces come first at each new level.
- When the visitor selects the open book in About, its surface color comes first.
- This change does not stop a request that the browser has started.
- The loader adds each new part to the bytes that it has.
- For the parts that go to the GPU, the loader selects 256 KB, 512 KB, 1024 KB or 2048 KB for each frame.
- The GPU keeps the current texture until the next texture has all its layers.
- The loader waits to read more parts while the tab is not visible or the visitor reads the flat page.
- The loader stops requests for the room when the visitor goes to a different room.
- With `auto`, the loader measures frame time, GPU time and the speed of the network.
- The loader does not count bytes that the browser shows as data from its cache.
- If the browser reads all the parts from its cache, the loader uses the speed that the browser gives.
- With `Save-Data`, `auto` uses only `economy`.
- The memory of the device and the maximum texture size of the GPU can limit the quality.
- The textures and the resolution change in the current room. The geometry and shadow maps change in the next room.

## Geometry and shadows

- For the first 3D room, the browser reads `scene.json` while the station code loads.
- If the browser has `DecompressionStream`, it can start to read the `.glb.gz` file at this time.
- The loader uses the same request when the room opens.
- If the browser cannot read the `.glb.gz` file, the loader reads the original `.glb` file of the same version.
- `python3 tools/pack.py --gzip` makes the `.glb.gz` files from the packed models of all rooms.
- `python3 tools/pack.py --zopfli` uses Zopfli in `pigz` to decrease the size of the gzip files.
- This command applies to the rooms, the exterior and the 3D viewer.
- The tool keeps a new file only if the size decreases and the file gives the same model.
- Both models use 16 bits for each position coordinate.
- The small model uses 8 bits for each normal component and each color component.
- The full model uses 10 bits for each normal component and 12 bits for each color component.
- At `economy`, the loader selects `mobile.glb`.
- At `auto` and `balanced`, the loader also selects this model on small screens and when the browser renders in software.
- A slow network or `Save-Data` can cause the loader to select the small model at these two levels.
- At `ultra`, the loader selects `room.glb`.
- If the device reports `2 GB` of memory or less, the loader uses `mobile.glb` at all levels.
- The shadow map of a room with a window has 2048 × 2048 pixels.
- In software, this map has 1024 × 1024 pixels at all levels except `ultra`.

## Geometry of the Library and Fabrication

- `assets-src/writing/visibility.json` gives boxes for groups of up to 256 triangles in each model of the Library.
- `assets-src/projects/visibility.json` gives the boxes for Fabrication.
- The pack tool checks the model and its boxes against the `SHA-256` value in this file.
- If the value agrees, the tool writes the boxes to `extras.cull` in the model.
- For each camera, the browser uses these boxes to limit the number of triangles it draws outside the view.
- If the file does not exist or the value is incorrect, the tool shows a message and keeps the model without boxes.
- `python3 tools/pack.py --visibility writing` uses `tools/pack-visibility.mjs` to calculate the boxes from the two packed models.
- `python3 tools/pack.py --visibility projects` does the same for Fabrication.
- The command writes `visibility.json`, both models and `scene.json` again without a change to the textures.

## Shaders

- The station first builds the shaders of the last pass for the current effects and quality.
- When the browser renders in software, the station builds the bloom shaders while the loader reads the room.
- The shaders for the Library and Comms use the size of the probe before the probe texture is available.
- On a change of room, the station waits a maximum of 5 seconds for the shaders of the new room.
- The station draws the new room one time and waits for the GPU before the cover goes away.
- For the first frame in software, the browser can draw the page between the shadow, mirror, scene and bloom passes.

## The view in software

- The station draws the room in a texture before it sends the result to the canvas.
- While this work continues, the browser can show changes to the controls.
- If the visitor selects `Read now`, the Library can open the text before the next frame.
- If the size of the view changes, the station shows the last complete frame while the GPU draws the new frame.
- For this time, the station changes the position of each marker to agree with the visible part of the frame.
- When the view moves, the scene can use 75% of the width and height of the canvas.
- When the view stops, the scene uses the full size of the canvas.
- In a close view of a project, the station can keep the last frame on the screen when the camera stops.
- The loader can send texture data to the GPU without a new frame for each part.
- The station draws the scene again if the view changes or the GPU has a new set of textures.

## Shaders for other rooms

- On a DEV host, the `warm` query starts the work on shaders for the next rooms while the tab is not visible.
- For each room, the station reads `scene.json` and the first part of the geometry file without the textures.
- The station builds one shader program at a time and keeps the programs for the visit.
- The station stops this work when the tab is visible again.
- The station does not start this work on small screens, with `Save-Data` or at the minimum render quality.
- With `skip=warm` in the address, the station does not build these shaders.

## Checks of the pack tool

- The pack tool refuses a room if `room.glb` has visible duplicate faces or visible faces that overlap on the same plane.
- The check uses the cameras, doors, inspect positions and eye positions of the room.
- `python3 tools/geomcheck.py <room>` lists these faces.
- The pack tool checks all necessary layers before it replaces a room that works.
- The pack tool does not encode a stale layer that the room does not use.
- The pack tool refuses layers of different sizes in the same group.
- If the room does not have a necessary layer, for example `probe_c3.webp`, the pack tool keeps the room files that it made before.
