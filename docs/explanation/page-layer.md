---
type: explanation
title: The page layer
depends: [docs/reference/station.md]
---
# The page layer

The page layer is the Solid code in `src/app/` that draws parts of the page over the station.
It uses only the `Station` of the engine. See [the Station of the engine](../reference/station.md).

## Regions

The page has 7 regions: `hud`, `bar`, `picks`, `reader`, `contact`, `cover` and `addresses`.
`SOLID` in `src/app/regions.ts` is the list of the regions that Solid draws.
The legacy shell in `src/legacy-shell/shell.js` does not draw a region on that list.
The list is empty, so the legacy shell draws all regions.

## Start

`src/main.js` loads the page layer only when `SOLID` has a region, or when the query has `ui=demo`.
On a host that is not a DEV host, the page does not use the query `ui=demo`.
After the engine makes the `Station`, the legacy shell calls the `mount` function of `src/main.js`.
That function gives the `Station` to `mount()` of `src/app/main.tsx`, which draws the page layer in `<div id="app">` of `index.html`.

## The values of the Station

`src/app/state/station.ts` gives each value of the `Station` as a Solid accessor.
Each accessor follows the changes of its value, so the page layer does not read the engine again and again.
A clock gives the time each 500 ms for the live values of the rooms.
The components receive the `Station` and the accessors from `StationContext`.

## UI SDK

Each component of UI SDK that the page uses has one file in `src/app/ui/`.
That file gives the CSS classes of the site to the component.
Only the files in `src/app/ui/` can use `@ui-sdk/solid`. A rule in `.oxlintrc.json` finds each other use.

## The demo

The demo shows the camera view of the `Station` in a control of UI SDK, with the two items `WIDE` and `CLOSE`.
Open `/?ui=demo` on a DEV host to see it.
The component tests of the demo use `checkPattern` of UI SDK and the checks of `@solidjs/diagnostics`.
