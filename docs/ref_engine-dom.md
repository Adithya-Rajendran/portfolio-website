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
| `src/engine/kit/canvas.ts` | 1 | A 2D canvas for the texture of a label, a book, a wall screen, the reader, the receive way or Comms | - |
| `src/engine/hologram.ts` | 1 | A 2D canvas for an image of the hologram | - |
| `src/engine/reader.ts` | 30 | The `#reader` element, the article in it, its listeners and the size of the window | `U5` |
| `src/engine/comms.ts` | 10 | The `#comms` element, its links, its listeners and the size of the window | `U6` |

## Other uses of the browser

The regex does not find these uses of the browser in `src/engine/`:

- `requestAnimationFrame` and `localStorage` in `src/engine/station.ts`.
- `matchMedia` for reduced motion in `kit/motion.ts`.
- `navigator` in `context.js` and `room/textures.ts`, and `navigator.clipboard` in `reader.ts`.
- `new Image()` in `hologram.ts`.
- `location` in `dev.js`, `reader.ts` and `comms.ts`.
- On the canvas: the `webglcontextlost` listener and `style.cursor`.
