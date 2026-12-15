---
type: reference
title: The Station of the engine
depends: [docs/reference/engine-dom.md, docs/reference/test-hooks.md]
---
# The Station of the engine

This reference gives the parts of `Station`, which `createStation(canvas, content, site, host)` in `src/engine/station.ts` returns, and tells which part of the site sets each value and which part reads it.

The types are in `src/engine/types.ts`.

The page layer in `src/app/` uses `Station` for the rooms and `src/engine/room/streaming.ts` for the quality of the textures.

The lines of the engine that use the page are in [the page parts that the engine uses](engine-dom.md).

## Arguments of `createStation`

| Argument | Set by | Contents |
|---|---|---|
| `canvas` | `src/app/shell/boot.ts` | The `<canvas id="scene">` element. |
| `content` | `src/app/shell/boot.ts` | The data of `content.json` after `furnish()` of `src/content/site.js`. |
| `site` | `src/app/shell/boot.ts` | The posts, the projects and the profile from `loadSite()` of `src/content/load.js`. |
| `host` | `src/app/shell/boot.ts` | The functions of the page that the engine calls. See the list below. |

## Functions of host

| Function | Used by | Contents |
|---|---|---|
| `onLink(href)` | A click on the canvas on a link of the open field of Comms. The reader region of the page layer gives the links of an article to the page. | The page goes to the address, or goes back when `href` is `null`. The page opens an address that is not a room or an article in a new tab. |
| `onShown()` | The reader, when the page tells it that the article is in `#reader` | The page writes the address of the article. |
| `travel(to)` | `Station.travel` and a door with one stop | The page loads the room `to`, with a new address. |

## Values that the page reads

Each value has `get()` and `subscribe(fn)`.

`subscribe` calls `fn` with the new value when the value changes, and gives a function that stops the calls.

| Value | Set by | Read by | Contents |
|---|---|---|---|
| `room` | `enter` | The loader of the page | `{ id, status, progress, label, error }`. `id` is the room that shows, or `null` while no room shows. `status` is `'loading'`, `'ready'` or `'failed'`. |
| `focused` | `focus`, `back`, `step`, `read`, `tap` and each frame | The inspect bar, the caption of the bar and the address | `null`, or the pick in focus: `pick`, `name`, `verb`, `aside`, `steady`, `backLabel`, `tour`, `ways`, `options`, `current`, `list`, `canRead`, `readLabel`, `typing`, `reads`, `url` and `title`. |
| `picks` | Each frame | The cue, hero button, dialog and markers | Each live pick has `id`, `name`, `verb`, `kind` and `canRead`. Other possible fields are `path`, `headline`, `surface`, `stops`, `cta` and `cue`. |
| `pointed` | Each frame | The display lock | The pick under the pointer, or `null`. |
| `gliding` | `focus` and each frame | `display.state()` | `true` until the camera is at the pick in focus, or back at the room. |
| `wideAtRest` | Each frame | The cue | `true` when the full view of the room does not move and no pick is in focus. |
| `hintTurnDone` | Each frame | The hint | `true` after the visitor turns the route map. |
| `reader` | Each frame | The reader region and `window.__lobby.reader` | `{ state, url, title, phone }`. `state` is `'closed'`, `'scanning'` or `'open'`. `title` is the title of the post or the project at `url`, or `null`. |
| `contact` | Each frame | The Contact region | `{ open, links }` for the field of Comms. `open` is `true` while the field is open. Each link is `{ label, note, url }`. |
| `view` | `setView`, `focus` and each frame | The nav, markers and dialog | `'wide'` or `'close'`. |
| `volumesCount` | `enter` | The facts of the room | The count of books on the shelf of the Library. |
| `turn` | `enter` | The drag and the wheel on the route map | `null`, or the functions of the route map that the page uses, with `usable()`, `grip()` and `feel`. |

## Functions that the page calls

| Function | Used by | Result |
|---|---|---|
| `enter(id, { want })` | The page, at the start and for a new room | The engine loads the room `id`. `want` is the slug of a book that the Library must have on its shelf. |
| `start()` | The page, after the first room loads | The engine draws the first frame and starts each frame. |
| `focus(id, { travel, destination })` | The buttons of the picks, the dialog, the cue and the hero | The focus goes to `id`. With `travel: false`, a door does not start a move. A door with many stops can open to the room `destination`. |
| `back()`, `step(d)`, `choose(i)`, `travel(to)` | The inspect bar and the keys | The actions of BACK, of the tour, of an item of the list and of a door. |
| `read(id)` | The `Enter` key, the READ button and the buttons of the room's things | The reader opens the pick in focus, or the pick `id`. The result is `false` when the pick has no article. |
| `readAt(url, { fly })` | The address of an article, the hero button | The reader opens the article at `url`. |
| `jump(anchor)`, `readerScrollTo(anchor)` | Not used | These functions do not change a value. The reader region of the page layer goes to the headings. |
| `closeReader()` | A call with the reader in focus | The reader closes. |
| `reads(url)` | The page that a visitor reads without the station | `true` when the room can show the article at `url`. |
| `rectOf(id)` | The display lock, the cue and the buttons of the room's things | The `Rect` of a pick in CSS px. |
| `soundPoint(id)` | The sounds of the room | The position of the pick from the camera, or the position of the drone when `id` is `null`. The result is `null` if there is no source. |
| `frameOf('reader')` | The reader region, in each frame | The size and the transform of `#reader`, and the part of it that shows. The result is `null` until the page tells the engine that the article is in `#reader`. |
| `setReaderContentReady(ready, headHeight)` | The reader region | The page tells the engine that the article is in `#reader`, and gives the height of `.reader-head` in CSS px. |
| `contactField()` | The Contact region | The text canvas of the open field and its `Rect` in CSS px. |
| `contactLinkRect(i)` | The Contact region, in each frame | The `Rect` of the link `i` of Comms in CSS px. The result is `null` until the field is open and does not move. |
| `setContactLinkState(i, { hover, focusVisible })` | The Contact region | The field draws the fill of the link `i` when `hover` is `true`, and its ring when `focusVisible` is `true`. With `i` `null`, the field draws no fill and no ring. |
| `setCovered('bar', rect)` | The inspect bar, when it shows, hides or changes | The `Rect` that the inspect bar covers, or `null`. The reader keeps the READ glyph above it. |
| `setView(view, { now })` | The navigation and the step into the station | The camera goes to the full view or to the close view. With `now`, it is there at once. |
| `pointer(x, y, type, how)`, `pointerGone()`, `tilt(gamma, beta)` | The pointer and the device angle | The camera sways, and in each frame the engine sets the shape of the pointer from the pick under the pointer. The READ glyph shows when the pointer is above it. |
| `orbit(dx, dy)` | A drag in the close view of an exhibit | The camera changes angle if the pick has `inspection`. |
| `tap(x, y)` | A click on the canvas | The focus goes to the pick under the point. On a link of the open field of Comms, the engine gives the address of the link to `host.onLink`. |
| `setActive(on)` | The class of `<html>` | The engine draws only when the page is in the station mode. |
| `resize(width, height, dpr)`, `setHidden(hidden)` | The window | The size of the image, and a new start of the GPU times. |
| `onFrame(fn)` | The display lock, the cue, the buttons of the picks, the reader region, the Contact region and the sounds | The engine calls `fn` after it draws a frame, and when it does not draw. |

## Fields of a pick in the engine

`src/engine/room/picks.ts` makes each pick.

Only the engine reads these fields.

`window.__lobby.picks` gives the same objects to the tests, as [the test hooks](test-hooks.md) tell.

| Field | Set by | Contents |
|---|---|---|
| `mesh`, `bounds` | Each pick | The mesh under a click, and the outline of the pick. |
| `pose` | Each pick | The position of the camera and its target when the pick is in focus. |
| `name`, `verb`, `cue`, `cta` | Each pick | The words of the display lock and of the cue, and the pick of the hero button. |
| `door` | A door | `{ label, to, stops }`. |
| `options`, `current`, `list` | The terminal of the Library | The items of the list in the inspect bar, the current item, and `true` for the list of books. |
| `enter`, `enterLabel`, `source`, `returnLabel` | `offers()` | The pick that reads this pick, its button and the article. |
| `reads`, `aside`, `steady`, `live`, `calm`, `typing`, `back`, `backLabel`, `url`, `title` | The pick of the reader | The values of the reader. |
| `click`, `cursor` | Comms | The address of the link of Comms under a click, and the shape of the pointer above it. |
| `station` | A route stop | The index of the route stop. |
| `onFocus`, `left` | Each pick | The functions that the engine calls when the focus changes. |
