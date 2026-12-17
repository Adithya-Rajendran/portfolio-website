---
type: explanation
title: The reader
depends: [docs/reference/scene-json.md, docs/reference/test-hooks.md]
---
# The reader

The reader shows the article of a page on a reader panel in the room.
A pick that gives a text to read has the function `source()`, and `ReadSource` in `src/engine/types-f4c.d.ts` gives all its fields.

## The fields that the tests use

| Field | Meaning |
|---|---|
| `url` | The page of the article: `/blog/<slug>/`, `/portfolio/<slug>/` or `/experience/#<id>`. |
| `how` | The way that the thing opens: `'scan'` (the default), `'unfold'`, `'assembly'` or `'receive'`. |
| `bodies` | For `'scan'`: the things that the scan goes across in place of a flat sheet. Each body is `{ position, quaternion, size: [w, h, d], reads }`, a box in the room. `reads` marks the box where the light of the reader panel starts. |
| `station` | For `'unfold'`: the sheet and the model of the route stop, `{ page, holder }`. `page` is the sheet, a sprite with `userData.pane`. `holder` is the model. |

## The states

For each way, the reader goes through the states `closed`, `scanning` and `open`, in this sequence.
The bar gives the control to read an article when its thing goes into focus.

In the Library a marker shows on the open book. A click on either page or the button opens the current note.
Then `picks.find(p => p.reads).live()` is true, and the page shows `ReadGlyph`.
For a model or a pick with `surface: 'projection'`, the bar gives the control without a second button under the thing.
For a model in focus in Fabrication or the Lounge, a second press on the model opens the article.

For a project with a 3D demo, the top bar of the reader has a link to the demo.
With the Back control of the browser, the visitor returns to the initial room and the same place in the article.
The full view of Fabrication and one exhibit can have the same address.
For this reason, the history of the browser also keeps the name of the exhibit in focus.
With this name, Forward can show the same exhibit or the full room.

With reduced motion, the camera goes to the article at once.
On a slow device at the automatic setting, the reader can also show the article when it has the data.
The visitor then does not wait for the scan to end.

## The ways that a thing opens

| Way | Things | What the page shows |
|---|---|---|
| Scan of a flat thing | A volume in the Library, an exhibit in Fabrication | After READ, the state is `scanning`, with `ScanSheet` and one `ScanFan`. The glyph shows `SCANNING`. |
| Scan of things with a shape | The books of the Lounge, from `focus[].boxes` in `scene.json` | One `ScanBody` for each box, and a `ScanFan` to each box. There is no `ScanSheet`. The glyph does not show `SCANNING`. |
| Assembly | The button for all projects in Fabrication | The parts of `ProjectTiles` come together to form the panel for the list. With reduced motion the list opens at once. |
| Receive | The address of an article without a model in the room | The reader does not give READ. There is no `ScanFan`, `ScanSheet` or `ReadBeam`. `ReadFlow` shows while the article comes. After CLOSE, the reader does not give a thing back, and the button opens the article again. |
| Unfold | A route stop in Navigation | The visitor opens the article from the bar or the route stop. The reader does not scan. `ReadPrint` shows for a short time. The sheet of the route stop is dark while the reader panel shows its print. It is also dark while the visitor reads the article. Then the reader panel stops, and the words come. |

- For the books of the Lounge, the display lock goes around the books, and the pick mesh is the box that holds them.
- With reduced motion, the receive way is a cut, with no `ReadFlow`.
- While the camera moves, the page hides `#reader` on a frame where a corner of its box is not in front of the camera.
- The page also hides `#reader` on a frame where its box on the screen is more than four times the screen.
- A CLOSE during the unfold folds the reader panel where it is. After it, each sheet has `material.opacity` 1.
- In the Library, the covers and the catalogue use meshes with `userData.screen`.

See [the scene file](../reference/scene-json.md) for the boxes and [the test hooks](../reference/test-hooks.md) for the meshes of the reader.
