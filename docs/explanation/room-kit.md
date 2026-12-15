---
type: explanation
title: The shared kit of the rooms
depends: [docs/reference/review-pages.md]
---
# The shared kit of the rooms

The Blender scripts of the rooms share builders for the things that more than one room has.
A builder is a Python function that makes one family of objects.
Shared furniture has one definition in Python, but each room bakes it into the lightmap atlas of that room.
The kit does not make instances at run time, and it does not decrease the downloads.

## The shared parts

The doors in the Atrium and the other rooms have the same opening.
The builder in `blender/habitat.py` keeps the gaskets and the controls in the same positions.
Each room supplies its signs.
An exit for the crew can appear in the model without a pick for the visitor.

The Library and the Lounge use the same shelves and books from `blender/assets_reading.py`.
Only the Library has a catalogue on the table.
The browser loads the titles of the notes from the site data.
A new note can appear without a new bake.

The rooms with a view of Earth use the same sky system.
The telescope in the Lounge uses a second image of Earth.
The browser loads that image when the visitor looks through the lens.

## How the robots move

A model of a robot that moves must keep its joints after the bake.
The browser moves the arms and the cameras with the room clock.
The three service robots in `blender/robots/` have a model for each of two sizes.
The browser loads the model when the work area comes into view.
Blender uses the full model for the first image of the room.

The lift and the camera in Fabrication use the same reference point on the target.
The camera can follow the target as the lift goes up.
In the Library, one camera reads the cards while a second camera follows the drone.
The Lounge has no robots.

## How a builder works

- The first argument of each builder is a Blender placement matrix `M`.
- Before the room loads the module, it supplies its `MAT` and `EM` palette. For example, the kit of the Lounge and the Library uses `BOOKS` and the keys of its materials. `map_table` uses `EM_core` of Navigation.
- A builder uses only local dimensions. The script of the room keeps the fixed positions of the room, the labels on the walls and the data of the picks.
- The canonical studio of a builder is the set of materials that the builder can use.
- `src/engine/routemap.ts` places the route stops on the table. The models turn with the orrery.

[The review pages](../reference/review-pages.md) show the builders, their studios and where the rooms use them.
