---
type: reference
title: The room files
depends: [docs/reference/scene-json.md]
---
# The room files

This reference gives the files that `tools/pack.py` makes for each room in `public/assets/<room>/` from the bake files in `assets-src/<room>/`.

## Files

| File | Contents |
|---|---|
| `scene.json` | The cameras, the doors and the things in the room. See [the scene file](scene-json.md). |
| `room.glb` | The geometry. |
| `room.head.json` | A copy of the JSON part of `room.glb`, with no vertex data. |
| `tex/` | The textures of the baked light, in KTX2 format. |

## Textures

- Each sky angle and each orrery position has one KTX2 file for each layer: `<group>_s0.ktx2` and `<group>_c0.ktx2` and the next numbers. `tex_layers` in `scene.json` gives the number of layers.
- The room loader loads the layers that the room uses before the cover goes away, and the other layers after it.
- The pack tool cuts each other texture, except the probe, into two files.
- `<name>.tail.ktx2` holds the levels that are more than a quarter of the full size.
- `<name>.head.ktx2` holds the other levels. The cover goes away when the room has the head files.
- On a change of room, the station waits until the GPU has the shaders of the new room. The station waits for a maximum of 5 seconds.
- On a change of room, the station draws the new room one time and waits for the GPU before the cover goes away.
- When the tab is not visible, the station builds the shaders of the rooms that the visitor can go to next.
- For each of these rooms, the station reads `scene.json` and `room.head.json`, with no textures.
- When a room has no `room.head.json`, the station reads only the first part of `room.glb`.
- The station builds one shader program at a time, and it keeps the programs for the visit.
- When the tab is visible again, the station stops. It continues when the tab is not visible again.
- The station does not build these shaders with `Save-Data` or at the minimum quality.
- With `skip=warm` in the address, the station does not build these shaders.
- The browser loads the tail after the head and joins the two parts. `tex_split` in `scene.json` gives the cuts.
- After the cover goes away, the browser sends each full texture and each later layer to the GPU in parts.
- The parts of one frame have a maximum of 1024 KB.
- A texture with a maximum of 2 levels, or a texture with a tail of less than 64 KB (`MIN_TAIL` in `tools/pack.py`), is one file.

## Checks of the pack tool

- The pack tool refuses a room when its `room.glb` has faces on the same plane that overlap, or faces that are duplicates. This applies only when a camera, a door, an inspect position or an eye position can see them. These faces flicker in the browser.
- `python3 tools/geomcheck.py <room>` lists these faces.
- The pack tool checks all necessary layers before it replaces a room that works.
- The pack tool does not encode a stale layer that the room does not use.
- The pack tool refuses a room when a layer is not there, for example `probe_c3.webp`, and it keeps the room files that it made before.
