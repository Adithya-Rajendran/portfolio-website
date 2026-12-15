---
type: reference
title: The page parts that the engine uses
depends: []
---
# The page parts that the engine uses

This reference gives the lines in `src/engine/` that use the page outside the canvas of the station.

The unit test `src/engine/dom.test.ts` finds the lines that agree with this regex, and compares the count of each file with the table.

```text
document\.|querySelector|innerHTML|classList|(^|[^.\w])addEventListener\(|(window|document|globalThis)\.addEventListener|innerWidth|innerHeight|devicePixelRatio|document\.hidden
```

## Lines for each file

| File | Lines | Use | Until |
|---|---|---|---|
| `src/engine/kit/canvas.ts` | 1 | A 2D canvas for the texture of a label, a book, a book cover, the reader, the receive way or Comms | - |
| `src/engine/room/streaming.ts` | 1 | The `data-handheld` attribute for small screens | - |
| `src/engine/room/textures.ts` | 1 | The state of the tab and the `browse` class for texture requests | - |
| `src/engine/station.ts` | 1 | The `browse` class when the station starts a frame | - |

## Other uses of the browser

The regex does not find these uses of the browser in `src/engine/`:

- `requestAnimationFrame` and `localStorage` in `src/engine/station.ts`.
- `matchMedia` for reduced motion in `kit/motion.ts`.
- `navigator` in `context.js`, `room/streaming.ts` and `room/textures.ts`.
- `localStorage` and the `arcadia:quality` event in `room/streaming.ts`.
- `location` in `dev.js` and `comms.ts`.
- `Image` and `decode()` in `lighting.ts`.
- On the canvas: the `webglcontextlost` listener and `style.cursor`.
