---
type: explanation
title: The site
depends: [docs/explanation/station.md, docs/reference/rooms.md, docs/how-to/prepare-checkout.md, docs/explanation/vite-output.md]
---
# The site

Arcadia Station is a portfolio site with 3D rooms.
Blender calculates the light of the rooms with a path trace, and the browser shows them with three.js.
The site is HTML, CSS, JavaScript and TypeScript, and [Vite](vite-output.md) makes the bundles from the scripts in `src/`.

- [The station](station.md) tells the story world of the rooms.
- [The rooms](../reference/rooms.md) gives the path and the source of each room.
- [The guide to serve a new checkout](../how-to/prepare-checkout.md) gives the steps that make the rooms and the pages of a new checkout.
