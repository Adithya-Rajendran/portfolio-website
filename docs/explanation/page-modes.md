---
type: explanation
title: The modes of the page
depends: [docs/explanation/exterior.md, docs/explanation/reading.md, docs/reference/visitor-controls.md]
---
# The modes of the page

The pages of the portfolio include the content in `#page`.
A visitor can read the work without a download of the 3D rooms.
A script in `index.html` sets a class on `<html>` before the browser shows the page.
The page at `/station/` has a different shell.

The menu in `#pagenav` uses `<details>` so it can open without JavaScript.
The site gives each main link a position on the page outside the canvas.

## The first view

With WebGL 2, the first visit starts in the station.
The script sets `class="station"` to hide `#page` and show the room.
The home page opens in the Atrium.
A direct link to a post or a project opens the article in [the reader](reading.md) in its room.
This also applies to small screens, `Save-Data` and reduced motion.

The query `?view=read` opens the standard page for that address.
The script uses `class="browse"` to show the navigation and the content.
The site can also give this view to agents and to browsers without WebGL 2.
The script sets `media` on `link[data-cover]` only in `browse` so entry to 3D does not load the header image.

## The return to the standard page

`Exit 3D` sets `arcadia:view` to `read` in `localStorage`.
The script checks the setting before the browser requests an image of the room.
The standard page can then open on the next visit or in a new tab.
If the browser prevents access to `localStorage`, the site can use `sessionStorage` for the current tab.
Without access to both, the site can keep `?view=read` in the links between pages.

The setting also applies when the browser opens an address with `?view=3d` or [the view from orbit](exterior.md) again.
An address that names an exhibit gives the standard page of its project.
If `Back` opens a copy of a 3D page, the script checks the setting again.
The script removes the setting only when the visitor selects a 3D control or a link to a 3D view.

## The move into a room

The links from orbit go to a room with `?view=3d`.
For a project link from the home page, the picture of the exhibit can move into the image of the room.
The style at the start of `index.html` sets `@view-transition` before the style sheets load.
With reduced motion, the image of the project does not move.
The browser can keep that image for 100 ms before it shows the view of the exhibit.

On a page with `Explore in 3D`, the button starts the room on the same page.
In both cases, `src/main.js` checks for WebGL 2 before the room loads.

At a room address, `<template id="arrival-set">` contains the images for entry to 3D.
The script in the head of `index.html` shows one image in `#transit` before `src/main.js` starts.
The browser does not request the other images in `#arrival-set`.
The visitor can use `Exit 3D` at this time to read the page or the project.
When `src/flight/transit.ts` starts, it keeps the same image while the engine makes the first frame.

A direct link to an exhibit in Fabrication starts with an image of that exhibit.
The page requests the view of the full room only if the visitor goes back to the markers.
The browser selects a view with the correct width and height for the screen.
With `Save-Data`, the browser uses the minimum resolution for each view.

At a room address, `src/flight/guidance.ts` adds markers to this image if the labels are on.
A door changes the address and the name of the room on the same page.
The browser can keep the last image until it has an image of the next room.
The page hides the new markers until that image loads or fails.
The links to the articles work while the browser waits for the image.

The visitor can open an article before the engine starts.
In this case, `src/flight/reading.ts` shows the article in the area of the reader.
The reader uses the same article and keeps the position in the text.
This prevents a second move to a heading after the visitor starts to read.

The room opens in full view if the visitor does not select an exhibit.
If the visitor selects an exhibit, the camera goes to it.
The page moves the focus from a marker to the same pick or from the controls of an exhibit to `Back`.

In the station, the reader can show an article without a change of page.
[The controls of the site](../reference/visitor-controls.md) include a way back to the standard page.
After entry on the same page, the browser can return to the same scroll position.
If the path changed or the room continues to load, the browser opens the current address with `view=read`.

The line length can change on the standard page.
For this reason, `src/content/reading-place.ts` saves a position in a block of text or an image in `sessionStorage`.
The standard page uses this position once, only for the same path and for a maximum of 60 seconds.
After a scroll with the wheel or an action with the keyboard, mouse or finger, the page stops the changes of position.

## The page without a class

Without JavaScript, the browser shows the HTML of the page.
If WebGL 2 or the room code fails on a direct link to an exhibit, `window.stationPlain` opens the standard project page.
If the visitor selects 3D without WebGL 2, the same function removes the class and shows the notice `#nogl`.
After a change of path, a `webglcontextlost` event opens the current page with `view=read`.
