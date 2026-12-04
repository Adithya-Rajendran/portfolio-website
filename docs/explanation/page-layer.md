---
type: explanation
title: The page layer
depends: [docs/reference/station.md, docs/reference/urls.md]
---
# The page layer

The page layer is the Solid code in `src/app/` that draws parts of the page over the station.
It uses only the `Station` of the engine. See [the Station of the engine](../reference/station.md).

## Regions

The page has 7 regions: `hud`, `bar`, `picks`, `reader`, `contact`, `cover` and `addresses`.
Solid draws all of them.
The router in the region `addresses` keeps the address of the page.

## Start

When the browser has WebGL 2, `src/main.js` loads the page layer and `boot()` of `src/app/shell/boot.ts` at the same time.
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
`stationHistory()` in `src/app/routes/history.ts` is the only code of the site that writes the history of the browser.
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

`Hud` in `src/app/components/Hud.tsx` draws `#hud` with the name of the station, the nav, the hero, the facts and the hint.
`#hud` has the class `hidden` while a room loads, and the class `inspecting` while a thing is in focus.

- `Nav` draws a link to each room. The link of the current room has the class `here` and `aria-current="page"`.
- `Nav` also draws two buttons for the camera view: `WIDE` and the close view of the room. The button of the current view has `aria-pressed="true"`.
- In the nav, the keys `ArrowUp` and `ArrowDown` move the focus to the next link of a room. The key `V` changes the camera view. The keys `ArrowLeft` and `ArrowRight` go to the next stop of the tour.
- `Hero` draws the words of the room, the headline, the lines with live values and the button of the room.
- `Facts` draws the facts of the room, and `Hint` draws the hint.
- The components write the words of the data as text, and not as HTML.

## The room's things

`src/app/components/Picks.tsx` draws the region `picks`.

- `src/app/components/marks.ts` moves the display lock and the cue to the picks in each call of `onFrame`. It reads `rectOf` and the values of the `Station`, and it does not read a Solid signal.
- `#lock` is in `index.html`. The marks make `#cue` from a copy of `#lock`.
- The display lock shows on the pick under the pointer, or on the pick of the button that has the keys. It does not show on the pick in focus.
- After the first frame of the first room, the region loads `src/app/components/Things.tsx`. That component has one button for each live pick, with the name and the verb of the pick as the name of the button.
- In each frame, each button moves to the `Rect` of its pick. The button is not visible and does not receive the pointer, so a click goes to the canvas.
- A button of a pick that does not show moves out of the window.
- `src/app/ui/ScenePicks.tsx` makes `scene-picks` with UI SDK. `scene-picks` gives the keys to the buttons.

## The keys of the room's things

- `Tab` goes to one button of the group. That button is on a pick that shows.
- An arrow key moves to the next pick that shows in the direction of the key on the screen. `Home` and `End` go to the first pick and the last pick.
- An arrow key on a button of the group does not step the tour. Other keys, for example `V`, go on to the page.
- The first `Enter` on a button selects the pick, as a click does. The second `Enter` reads the pick, if the pick has an article. If the pick has no article, the page does not change on the second `Enter`.
- `Escape` goes back to the room. When no pick is in focus, `Escape` removes the keys from the button. `Escape` also removes the last words of the group from the live region.
- When the keys go to a button, a screen reader tells the name and the verb of its pick.
- When a pick goes into focus, `#named` tells its name. The group does not tell the name again.
- When the group reads a pick, a screen reader tells `Reading` and the name of the pick.

## The inspect bar

`src/app/components/Bar.tsx` draws the region `bar`: `#inspectbar`, and `#named` with the name of the pick in focus.
When a pick goes into focus for the first time, the region loads the controls in `src/app/components/InspectBar.tsx`.

- BACK, the two buttons of the tour and the count are a toolbar of UI SDK. The left and right arrow keys move between its buttons.
- A door with one way has one button. A door with more stops has a menu of UI SDK in `src/app/components/Stops.tsx`, which loads only for that door.
- The books of the Library terminal are a list box of UI SDK. The up and down arrow keys move between the books.
- `Enter`, `Space` or a click on a book makes it the current book. A second `Enter` on the current book opens it in the reader.
- In a window of 720 px or less, the list shows only the current book. A click on that book opens the full list again, which moves up from the bar.
- READ is a button after the list.
- The bar keeps `Enter` and the left and right arrow keys of the toolbar. `src/app/shell/keys.ts` does not receive these keys.
- In an open menu, `Escape` and the left and right arrow keys close the menu and put the focus on its button. A second `Escape` goes back to the room. `Tab` closes the menu and moves the focus to the next button.
- When the reader closes, the focus goes back to the bar. It goes to the current book, READ, the first book, the button of the hero or BACK, in that sequence.
- When the bar shows, hides or changes, it gives the `Rect` that it covers to `setCovered('bar', rect)` of the `Station` at once. The engine keeps the READ glyph above that `Rect`, so the page does not measure the bar in each frame.
- The `Rect` has the place of READ also when READ does not show, so the glyph does not move when READ shows. The bar measures the layout without the transform that moves the list up, so the `Rect` is correct while the list moves up.

## The reader region

`src/app/reader/region.tsx` loads the frame of the reader in `src/app/reader/Reader.tsx` after the next frame, when the reader opens for the first time.
On the page of an article, it loads the frame after the first frame of the room.
If the reader opens first for a different path, the region also loads the article components. It requests the data of that path at the same time.
The frame has the title, CLOSE, the contents, the article and a COPY button above each code block.
A bar under the article shows the part of the article above the view.

`articleFor()` in `src/app/reader/article.ts` gives the article for a path.
For the first path of the page, it moves the article of `#page` into the frame. The page then has one copy of the article, and it does not request the article again.
For a different path, it loads `src/app/reader/views.ts` and requests the data of the article, the file `article.json` of the path.
Then it draws the article with the components in `src/app/components/article/`.
The page generator uses the same components for the plain page, so the two articles are the same.

When the article is in the frame, the region calls `setReaderContentReady` of the `Station`.
In each frame, the region reads `frameOf('reader')` and sets the size and the transform of `#reader`.

The object in `src/app/reader/port.ts` connects the region and `boot()`.
The region gives the links and the title of the article to `boot()` through it.
`boot()` gives the headings of the addresses to the region through it.
A COPY button copies the code and shows `COPIED` for 1600 ms.
It also shows a toast of UI SDK that a screen reader reads.
The frame loads the toast when the reader opens.

## The Contact region

`src/app/contact/region.tsx` loads `src/app/contact/Contact.tsx` after a room with the links of Comms loads.
That component makes `section#comms` with one HTML link for each link in the value `contact` of the `Station`.
The engine draws the field of Comms and the image of each link, and each HTML link is on its image.
The HTML links are not visible, so the field looks the same as before the page layer.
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

`mount()` gives two functions to `boot()`: `offer` and `fail`.
`offer` shows the button `#stepin` of `src/app/components/Offer.tsx`, and `boot()` waits for the click on the button.
`fail` shows the message of a failure on the cover and sets `data-failed` on `#loader`.
When the reader or the button `#stepin` does not load, the region calls `fail` of `boot()`.

`boot()` writes the cause of a failure to the console. The cover shows only the short text of the notice `#nogl`.
At `/`, the cover also shows the links of `#nogl` under the message, and `boot()` sets the attribute `inert` on the other parts of the page.
The text of the cover is in `#what`, which has the role `status` at all times. A screen reader reads the label of the room and the message of a failure.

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
