---
type: explanation
title: The light of the rooms
depends: [docs/reference/lighting-checks.md, docs/reference/scene-json.md, docs/reference/room-files.md]
---
# The light of the rooms

The light of a room has two parts.
The baked light is part of the surfaces, and it does not change when the camera moves.
The reflections change with the eye, and the engine calculates them for each frame.

## Baked light

- `blender/bake.py` bakes the base atlases with Cycles in Blender 5.0.1, at a maximum of 4,096 px. It uses a maximum of 192 samples, an adaptive threshold of 0.015 and a maximum of eight bounces.
- The angular passes have a different resolution and a different number of samples.
- `blender/bake.py` encodes the light as HDR linear values of the scene. The site does the tone mapping.
- The rooms with a window have six baked angles of the sky and the bounce light of the sun.
- The Atrium also has three positions of the light of the orrery.
- [The room files](../reference/room-files.md#texture-size) give the resolution for each level of quality.
- The backdrop is a Cycles render of the outside only. It is not a lightmap of the inside.
- The fixed light and the contact shadows do not move when the camera moves.

## The sun through the window

The view of Earth has a small roll to keep the planet in the view of the room.
The direct sun of the window and its shadow map follow this roll.
The sky moves up to `3°` each way in a cycle of 120 seconds.
With reduced motion, the sky does not move.
The Atrium, Observation Lounge and Communications then keep the same shadow map until the direction of the sun changes.
The Library draws a new map each frame because the drone and its book can move.

- `src/engine/room/phases.ts` uses the sky layers at the first angle and the two angles next to it.
- The shadow camera points through the window.
- A filter of 4 × 4 texels compares each texel with the depth of the triangle that the light goes to. It uses the ray of the sun for that texel.
- The filter gives each texel a weight for the part of the texel that it covers. As a result, the edge of a shadow does not move in steps of one texel when the sun moves.
- A bias of some millimeters prevents errors of calculation, and the shadow does not move away from the thing that casts it.
- The drone and the open book receive sunlight and cast shadows.
- Their PBR materials also receive the light of the room from the path trace, without the sun. They do not receive a studio lamp or a second copy of the sun.
- The fixed lamps do not calculate shadows or bounce light again for the drone when it flies.

## Effects after the render

The post passes add four effects of light to the image of the room.

| Effect | What the visitor can see | How the engine makes it |
|---|---|---|
| Sun shafts | Sunlight that shows in the room, with the shadows of the window frame, and dust that moves. | A pass goes along the ray of each pixel in steps, in the box of the shadow map. At each step, it reads the shadow map of the window. |
| Depth haze | Haze that increases with the distance. | The last pass adds the bloom level with the most blur. The depth of the pixel sets the quantity. |
| Streaks | Lines of light along the x axis of the image, from the lamps. | Some passes apply a blur to the first bloom level along the x axis only. |
| Lens | Marks on the lens, more light around the bloom, and colors that move apart near the edges of the image. | A fixed texture of marks changes the bloom level with the most blur. The last pass moves two colors of light apart near the edges. |

- The browser reads the marks when the room uses the lens effect. The first frame does not wait for the image.
- If the browser cannot read the image, the other effects continue without the marks.
- The sun shafts stop at the window and at the first surface on the ray.
- The pass of the sun shafts has a lower resolution than the image. The last pass uses the depth of each pixel to select the texels of the shafts. Then the shafts do not cross the edges of objects.
- At `tier=0`, the effects use a small pass that writes only the depth. This pass draws each mesh that writes depth in the image, but not a mesh that is less than 6 pixels on the screen. This pass costs less than a copy of the depth of the image.
- The pass for the effects draws each baked surface one time. The main image and the mirror use a copy of the mesh for depth.
- At `tier=1`, the effects use the depth of the image, with less steps and a lower resolution. The lens does not move the colors apart.
- `scene.json` sets the quantity of sunlight in the shafts and the quantity of dust in each room. See [the scene file](../reference/scene-json.md#shafts).
- The dust uses a fixed texture of noise. Its motion uses the clock of the page. With a fixed clock, the image is the same each time.
- After three frames in sequence of 200 ms or more each, the governor goes from `tier=0` to `tier=1` at the minimum `scale`.
- If the sequence starts at `tier=1`, the governor sets the minimum `scale` and stops the effects.
- The sequence stops at a short frame, a low GPU time or a change of room. It also stops if the governor does not use the time of a frame that sends textures to the GPU.
- When the GPU time is more than the limit at `tier=1`, the governor stops the effects before the `scale` goes below 0.75. It also stops them at the minimum `scale`. The room then shows the sunlight mesh and the dust from before.
- When the sun shafts are on, the sunlight mesh shows only in the mirror, because the mirror does not show the sun shafts.
- The governor starts the effects again one time when the GPU time is much less than the limit and the `scale` does not change. If the effects go over the limit again, they are off until the end of the visit.
- The saved mode of the room keeps the effects off for the next visit only when it also keeps `tier=1`, for a maximum of 7 days. On that visit, the governor can start them again one time.
- At `tier=1`, the governor starts the effects again before it goes to `tier=0`.
- The haze, the rays and the lens marks do not show over the sky and the window. At `tier=0`, a depth pass of half size gives the edge of this mask, and the last pass reads 4 texels of it for each pixel. At `tier=1`, the depth of the image gives the edge. The query `hazemask=0` shows the effects over the sky on a DEV host, to compare the two looks.
- In the area of the Contact field on the screen, the last pass limits the light that the bloom, the haze and the lens add. Then the words of the field keep a contrast of 4.5:1 or more at each `tier` and `scale`.
- The query `fx` selects effects on a DEV host, for example `fx=shafts,haze` or `fx=none`. The governor does not change the effects when the query has `fx`.

## Reflections

- The floor uses the current camera, in a mirror. The blur of the reflection comes from the roughness and from the distance to the surface in the reflection.
- The opaque parts of the drone also write their distance.
- The sky is at infinity for each eye that renders, which includes the mirror.
- The polished fittings do not bake a glossy lobe into the base. `blender/reflection_probe.py` renders a local Cycles panorama with 128 samples.
- The panorama changes to five levels of roughness in linear radiance.
- The site projects the reflected ray into a box, and uses the reflectance at normal incidence and the roughness of the material.
- The polished batches with light from the window also have a directional highlight with a shadow.
- Where the normal of a polished surface changes much in one pixel, the engine increases the roughness of the highlight of the sun.
- This prevents a large change of a thin highlight between two frames when the eye moves, in the room and in the mirror.
- Each room has one static probe. The engine does not calculate the reflections between each pair of objects that move.
- The baked light keeps the sheen on rough surfaces.

## The chart of Navigation

- A planar pass on the chart of Navigation captures the live projected models and the reader over the static probe. It uses the eye in the reflection across the glass.
- This pass does not draw all of the room again.
- The labels of the reader are not lamps in this pass.

## Sheets in the rooms

The printed field atlas is an original illustration in `blender/textures_dl/field-folio.svg`, with a PNG copy that Git keeps.
In the room, it is a sheet with light on it, not an HTML element.

See [the lighting checks](../reference/lighting-checks.md) to measure these properties in the browser.
