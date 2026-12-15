---
type: explanation
title: The site
depends: [docs/explanation/station.md, docs/explanation/page-modes.md, docs/explanation/exterior.md, docs/reference/rooms.md, docs/how-to/prepare-checkout.md, docs/explanation/vite-output.md]
---
# The site

Arcadia Station is a portfolio site for projects, posts and a profile.
[The view from orbit](exterior.md) shows the station above Earth.
The visitor can read a standard page or open a 3D room, as [the modes of the page](page-modes.md) show.
Blender calculates the light of the rooms with a path trace, and the browser shows them with three.js.
The site is HTML, CSS, JavaScript and TypeScript, and [Vite](vite-output.md) makes the bundles from the scripts in `src/`.

- [The station](station.md) tells how the crew goes from a ship to a cabin.
- [The rooms](../reference/rooms.md) give the path and the source of each room.
- [The guide to serve a new checkout](../how-to/prepare-checkout.md) gives the steps that make the rooms and the pages of a new checkout.
