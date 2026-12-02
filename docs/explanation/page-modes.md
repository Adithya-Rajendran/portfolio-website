---
type: explanation
title: The modes of the page
depends: [docs/explanation/reading.md]
---
# The modes of the page

Each page of the site is in one of three modes.
A class on the `<html>` element tells the mode, and the style sheets in `src/styles/` give the styles for each mode.
A script of one line in the head of the shell sets the class.

| Class | When | What the page shows |
|---|---|---|
| None | JavaScript is off, the browser has no WebGL2, or the code of the station does not load. A room or the reader that does not load on a page with `#page` also gives this mode. | `#page` as a standard page that scrolls, with `#pagenav`. Without WebGL2, or when the code of the station does not load, the page also shows the notice `#nogl` with the cause. |
| `reading` | The address of an article, from the first paint. | The same page, while the Library loads under it. Then the page goes into the station, or it shows the offer `#stepin` if the visitor scrolled or the browser tells the page to save data. |
| `station` | All other addresses, and after the page goes into the station. | The 3D site. The page removes `#page` from view. |

An article page, `/blog/<slug>/` or `/portfolio/<slug>/`, starts in the `reading` mode.
The page of a room starts in the `station` mode.

The page at `/` has no `#page`.
When a room or the reader does not load at `/`, the page keeps the `station` mode. The cover shows the message of the failure and the links of the notice `#nogl`, and the other parts of the page have the attribute `inert`.

In the station, the reader shows a post on the reader panel `#reader`.
The reader uses `article.post` from `#page`. If `#page` does not have the post, the reader loads `/blog/<slug>/` and uses `article.post` from that page.
See [the reader](reading.md) for how a thing opens.

The page generator does not write the files in `src/` or the shell.
