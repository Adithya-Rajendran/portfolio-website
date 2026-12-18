---
type: explanation
title: The page layer
depends: [docs/reference/station.md, docs/reference/visitor-controls.md, docs/explanation/page-modes.md, docs/reference/urls.md]
---
# The page layer

The page layer is the Solid code in `src/app/` that draws parts of the page over the station.
The page gives the actions of the visitor to [the Station of the engine](../reference/station.md).
The quality controls also use `src/engine/room/streaming.ts`.

## Regions

The page has 7 regions: `hud`, `bar`, `picks`, `reader`, `contact`, `cover` and `addresses`.
Solid draws all of them.
The router in the region `addresses` keeps the address of the page.

## Start

At the start of a 3D room, `src/main.js` loads the page layer and `boot()` of `src/app/shell/boot.ts` at the same time.
It also loads the demo when the query has `ui=demo`. On a host that is not a DEV host, the page does not use the query `ui=demo`.
`boot()` makes the `Station`, and then it gives the `Station` and the content of the site to `mount()` of `src/app/main.tsx`.
`boot()` starts to load the first room before it calls `mount()`, so the room does not wait for the page layer.
`mount()` draws the page layer in `<div id="app">` of `index.html`, and gives back the state of the display lock and of the cue for the test hooks.

`boot()` also gives the words of the rooms and four of its functions: `enter`, `readPost`, `urlFor` and `fail`.
`src/app/state/page.ts` gives these to the components in `PageContext`.
If the page layer does not load, `boot()` stops the `Station` and keeps the plain page with the notice `#nogl`.
`src/app/shell/input.ts` gives the pointer, a touch, the angle of the device and the size of the window to the `Station`.
`src/app/shell/keys.ts` gives the keys of the page to the `Station`.

## The router

The router of `@solidjs/router` in `src/app/routes/Router.tsx` keeps the address of the page for all paths.
`stationHistory()` in `src/app/routes/history.ts` writes the history of the rooms.
The page loads the router when the opening of the first room starts, so the first frame does not wait for the router.

Until the router loads, `boot()` writes the history and reads Back and Forward from the browser.
If the router does not load, the page continues without it in the same way.
The router tells `boot()` each address that it goes to, also after Back and Forward.
`boot()` then tells the `Station` to go to the room of the address, to open its article, to go to its section or to close the reader.

When the visitor goes to a room or opens an article in the station, `boot()` writes the new address through the router.
The router does not change what a click on a link does, so a link to a page out of the rooms loads that page.
[The addresses of the site](../reference/urls.md#rules) gives the room and the article that each address names.

## The values of the Station

`src/app/state/station.ts` gives each value of the `Station` as a Solid accessor.
Each accessor follows the changes of its value, so the page layer does not read the engine again and again.
A clock gives the time each 500 ms for the live values of the rooms.
The components receive the `Station` and the accessors from `StationContext`.

## The head-up display

`Hud` in `src/app/components/Hud.tsx` shows the name of the current room, the mark of the station and the room controls.
`#hud` has the class `hidden` while a room loads, and the class `inspecting` while a thing is in focus.

- `Directory` gives the control for sound and the button `Rooms`.
- `Rooms` opens the dialog `#directory` at `All rooms` on each size of screen.
- `Nav` gives the links to the six rooms. The current link has the class `here` and `aria-current="page"`.
- `This room` gives the picks of the room, also when a pick is too small for a marker.
- `Facts` gives the live values, the hint and the source of the images in this tab.
- `Settings` gives the camera views, the switch for the markers and the quality of the view.
- `Hero` gives the name and the type of work in the Atrium.
- In the Library, the Lounge and Comms, the button of the room shows when the marker for that action does not show.

`Hologram` gives the light and position of a panel.
`HologramClose` gives its close button.
`src/content/scroll.ts` controls the motion of a list and the buttons that move it.
The list of notes on the first image uses the same controls as the list in the room.

## The room's things

`src/app/components/Picks.tsx` draws the region `picks`.

- `src/app/components/marks.ts` moves the display lock and the cue to the picks in each call of `onFrame`. It reads `rectOf` and the values of the `Station`, and it does not read a Solid signal.
- `#lock` is in `index.html`. The marks make `#cue` from a copy of `#lock`.
- The display lock shows on the pick under the pointer, or on the pick of the button that has the keys. It does not show on the pick in focus.
- `src/app/components/Things.tsx` adds the buttons to this region before the first frame.
- Each button has the name and the verb of its pick.
- The position of each button comes from the `Rect` of its pick. A button with no `Rect` moves out of the window.
- `pinboard.ts` gives visible buttons the attribute `data-pin` with the value `name` or `dot`.
- `points.ts` gives the short name, the order of the picks and the room of a door with many stops.
- `src/app/ui/ScenePicks.tsx` makes `scene-picks` with UI SDK. `scene-picks` gives the keys to the buttons.

## The keys of the room's things

[The controls of the site](../reference/visitor-controls.md#keys-of-a-room) give the keys of the buttons.
The group keeps its arrow keys so the tour does not move when the focus changes.
The dialog `#directory` keeps the keys of the room while the dialog is open.

When all the picks go out of view, a button with the keys keeps them and shows its name.
If no pick has the keys or the focus, `Tab` goes to the first pick on the next visit.

- When no pick is in focus, `Escape` removes the keys from the button and the last words from the live region.
- When the keys go to a button, a screen reader tells the name and the verb of its pick.
- When a pick goes into focus, `#named` tells its name. The group does not tell the name again.
- When the group reads a pick, a screen reader tells `Reading` and the name of the pick.

## The inspect bar

`src/app/components/Bar.tsx` draws the region `bar`: `#inspectbar`, and `#named` with the name of the pick in focus.
The region loads the controls in `src/app/components/InspectBar.tsx` while the first room loads.
The tour in Fabrication has five stops, one for each exhibit. A different marker gives the door to the Atrium.
The reader and the contact links each have a close button. The bar does not show while either is open.

- The close button, the two buttons of the tour and the count are a toolbar of UI SDK. The left and right arrow keys move between its buttons.
- A door with one way has one button. A door with more stops has a menu of UI SDK in `src/app/components/Stops.tsx`, which loads only for that door.
- The books of the Library terminal are a list box of UI SDK. The up and down arrow keys move between the books.
- `Enter`, `Space` or a click on a book makes it the current book. A second `Enter` opens it in the reader. A click on either page of the open book has the same effect.
- In a window of 720 px or less, the list shows only the current book. A click on that book opens the full list again, which moves up from the bar.
- The status of [the Library](../reference/visitor-controls.md#the-library) and the button to read a note have one row after the list.
- On large screens, the row keeps its height when the status and the button change, so the titles above it do not move.
- The bar keeps `Enter` and the left and right arrow keys of the toolbar. `src/app/shell/keys.ts` does not receive these keys.
- In an open menu, `Escape` and the left and right arrow keys close the menu and put the focus on its button. A second `Escape` goes back to the room. `Tab` closes the menu and moves the focus to the next button.
- When the reader closes, the focus goes back to the bar. It goes to the current book, READ, the first book, the button of the hero or BACK, in that sequence.
- When the bar changes, it gives its `Rect` to `setCovered('bar', rect)` of the `Station`.
- The engine keeps the book marker clear of that area. It does not measure the bar in each frame.

## The reader region

When a thing with an article goes into focus, `src/app/reader/region.tsx` requests the frame in `src/app/reader/Reader.tsx`.
For a path other than the first path, it also requests the article components and data.
With `Save-Data`, the region waits for a request to open the article.
The page keeps the frame out of view until the reader opens.

The frame has a close button, the contents, the article and a COPY button above each code block.
The title shows in the frame after the first heading moves out of view.
A bar under the article shows the part of the article above the view.

`articleFor()` in `src/app/reader/article.ts` gives the article for a path.
For the first path of the page, it moves the article of `#page` into the frame. The page then has one copy of the article, and it does not request the article again.

For a different path, `src/app/reader/views.ts` gives the data from `article.json` of the path.
The reader uses the same request if the region started it before the reader opened.
Then it draws the article with the components in `src/app/components/article/`.
The page generator uses the same components for the plain page, so the two articles are the same.

When the article is in the frame, the region calls `setReaderContentReady` of the `Station`.
In each frame, the region reads `frameOf('reader')` and sets the size and the transform of `#reader`.

The object in `src/app/reader/port.ts` connects the region and `boot()`.
The region gives the links and the title of the article to `boot()` through it.
`boot()` gives the headings of the addresses to the region through it.

A COPY button copies the code and shows `COPIED` for 1600 ms.
The UI SDK shows a message that a screen reader can read.
The frame loads the code for this message only after the first copy.
The first request for an article does not include this code.

## The Contact region

`src/app/contact/region.tsx` loads `src/app/contact/Contact.tsx` after a room with the links of Comms loads.
That component makes `section#comms` with one HTML link for each link in the value `contact` of the `Station`.
The engine draws the field of Comms and the image of each link, and each HTML link is on its image.

The field shows the link names. The HTML links give the controls for the pointer and the keys.
In each call of `onFrame`, each link moves to the `Rect` that `contactLinkRect` gives.
Until the field is open and does not move, the links are out of the window and the section does not receive the pointer.

- The section is `inert` until the field opens, and again after it closes.
- When the pointer goes on a link, or the keys go to a link, the region calls `setContactLinkState`. The field then draws the fill or the ring of that link.
- When the keys open the field, the keys go to the first link after 900 ms.
- When the field closes, the keys go back to the control that opened it.
- A click on the canvas on a link goes to `host.onLink`, which opens the address of the link in a new tab.

## The cover

`Cover` in `src/app/components/Cover.tsx` draws `#loader`. Then `mount()` removes the `#loader` of `index.html`.
The cover shows the label of the room that loads, and a bar with the part of the room that the loader has.
The cover has the class `done` when the status of the room is `'ready'`.
The bar of UI SDK loads after the first frame of the station. Until then, the cover shows a bar with the same look.

`src/main.js` gives the visitor the entry to the station, as [the modes of the page](page-modes.md) show.
The text of the cover is in `#what` with the role `status` for screen readers.
If the room fails to load, `boot()` writes the cause to the console and stops the engine.
The page shows the short message and links of `#nogl`.

The script in the head of `index.html` makes the page plain when the entry of the page does not start.
The script does this check when the browser has the full document, and again after 15 seconds.

## UI SDK

Each component of UI SDK that the page uses has one file in `src/app/ui/`.
That file gives the CSS classes of the site to the component.
Only the files in `src/app/ui/` can use `@ui-sdk/solid`. A rule in `.oxlintrc.json` finds each other use.

## The demo

The demo shows the camera view of the `Station` in a control of UI SDK, with the two items `WIDE` and `CLOSE`.
On a DEV host, the address `/?ui=demo` shows it.
The component tests of the demo use `checkPattern` of UI SDK and the checks of `@solidjs/diagnostics`.
