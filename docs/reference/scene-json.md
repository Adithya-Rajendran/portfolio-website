---
type: reference
title: The scene file of a room
depends: []
---
# The scene file of a room

This reference gives the fields of `scene.json` that the reader, the texture loader and the sun shafts use.

`tools/pack.py` writes this file with the other room files.

## focus

An entry of `focus` is a thing that the camera can come to, with the fields `c`, `r` and `dir`.

| Field | Contents |
|---|---|
| `boxes` | Not necessary. `[{ c: [x, y, z], size: [w, d, h], turn, reads? }]`, in the axes of Blender. |
| `boxes[].c` | The center of the box. |
| `boxes[].size` | The size along x, y and z. |
| `boxes[].turn` | The angle about the vertical, in radians. |
| `boxes[].reads` | `true` on the box where the light of the reader starts. |

- The room changes the axes (x, y, z) of Blender to (x, z, -y).
- When an entry of `focus` has boxes, the source of its exhibit has `bodies`, and the `bounds()` of its pick are the corners of the boxes.
- In the Lounge, `focus[0]` has two boxes for the books on the table. The box with `reads` holds the open field book.
- `telescope.head` and `telescope.aim` set the axis of the telescope. The lens shows `tex/eyepiece.webp` at 1×, 2× or 4×.

## Light and motion

- `spin.period` gives the time in seconds for one cycle of the view of Earth.
- `spin.phases` gives the count of angles in the sky layers.
- The value of `arm` is `true` in a room with a robot arm for the clock.
- `survey.center` gives the axis point of the camera on a robot.
- `survey.azimuth` gives the initial angle of that camera in radians.

## Geometry and textures

| Field | Contents |
|---|---|
| `mobile_model` | `true` when the room has a `mobile.glb` file. |
| `model_gzip` | `true` when each model also has a copy in `gzip` format. |
| `v` | The version in the address of each texture. The default is `0`. |
| `model_v` | The version in the addresses of both models and their `.glb.gz` copies. The default is `v`. |
| `tex_mobile` | The index of `tex/mobile-<n>.bin` for a small device when the room has no `tex_stream`. |
| `irradiance` | The groups that use one color map for the baked light and all sky layers. |
| `tex_layers` | The number of layers of each group of sky angles and orrery positions. |
| `tex_stream` | The four numbers `[file, start, size, drop]` for each texture part. |

The pack tool writes `tex_stream` in place of `tex_mobile`.

For `model_v`, the Library uses the first 16 characters of the `SHA-256` value of `room.glb` and `mobile.glb` in that sequence.

| Name in `tex_stream` | Part |
|---|---|
| `<name>.start` | The first bytes of the texture for a slow network, if applicable. |
| `<name>` | The bytes up to `economy`, after `.start` if present. |
| `<name>.mid` | The additional bytes for `balanced`, if necessary. |
| `<name>.tail` | All other bytes for `ultra`, if necessary. |

The first sky layer is `<group>_s0` and the first orrery layer is `<group>_c0`.

| Number | Value |
|---|---|
| `file` | The number `n` in `tex/stream-<n>.ktx2`. |
| `start` | The position of the first byte of the part, from 0 in the file. |
| `size` | The number of bytes in the part. |
| `drop` | The number of KTX2 levels of high resolution that the loader does not yet have after this part. |

## shafts

| Field | Contents |
|---|---|
| `shafts.density` | The quantity of sunlight in the shafts. The default is `1`. |
| `shafts.dust` | The quantity of dust in the sunlight, from `0` to `1`. The default is `0.5`. |
| `shafts.reach` | The distance from the window along which the shafts decrease. The default is `6`. |

- Only a room with a window and a sun shadow map shows sun shafts.
- The `density` of the Atrium is `0.9`, of the Lounge `0.45`, of the Library `0.7` and of Contact `0.2`.
- The `reach` of Contact is `3`, and the other rooms use the default.
