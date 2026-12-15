---
type: reference
title: The station model and drawings
depends: []
---
# The station model and drawings

This reference gives the source data, checks and files of the design study at `/station/`.

## Sources

| Source | Use |
|---|---|
| `station/design.json` | The orbit, the spin, the dimensions, the crew, the mass, the power, the heat and the cabins. |
| `station/model.py` | The positions of the cabins and the results for the study. |
| `station/routes.json` | The points of the path through each room, the areas for turns and the areas for work. |
| `station/support.json` | The positions of the lower decks, crew rooms and systems. |
| `station/arrangements.py` | The floor areas, the length of each path and the pressure at each lift. |
| `station/assembly.py` | The names, shapes, dimensions and positions of the parts of the station. |
| `assets-src/<room>/room.glb` | The mesh for the check of the cabin and for the drawings of the room. |
| `assets-src/<room>/scene.json` | The positions of the door, the main object and the camera. |

## Dimensions and spin of the model

| Item | Value |
|---|---|
| Height of the orbit above Earth | `717 km` |
| Length between docking ports | `420 m` |
| Outside diameter of a rim | `482 m` |
| Distance from the center of one rotor to the center of the other | `84 m` |
| Diameter and full length of a cabin | `26 m` and `61 m` |
| Radius of the deck | `224 m` |
| Time for one turn of each rotor | `30 s` |
| Crew | 48 persons |

## Values that the page calculates

- The function `rotation` in `src/station/figures.ts` uses `ω = π × rpm / 30` in radians each second.
- The effect of gravity at radius `r` in `m` is `ω² × r / 9.80665` in `g`.
- At the design speed, the result is `1.002 g` at the deck and `0.994 g` at a height of `1.8 m`.

## Power for one orbit

The function `balances` in `src/station/figures.ts` uses the minimum of three limits for the maximum load.

| Check | Supply | Use |
|---|---|---|
| Energy for one orbit | Energy from the solar wings | Energy for the load and the energy necessary to fill the battery again |
| Energy in shadow | Energy that the battery can supply | Energy for the load in shadow |
| Heat | Heat that the radiators can give off | Heat from the load, the crew and other sources |

- With one solar wing out of service, the model uses `75%` of the full supply from the wings.
- With one radiator out of service, the other radiators can give off `75%` of the heat.

## Example with three solar wings

| Item | Value |
|---|---|
| Initial load | `760 kW` |
| Additional load | `100 kW` |
| Total load | `860 kW` |
| Maximum load with three wings | `834.3 kW` |
| Minimum decrease in steps of `1 kW` | `26 kW` |

The `Extra compute` control uses steps of `5 kW`, so the maximum additional load with three wings is `70 kW`.

## Positions

- The station has its origin at the center of the spine.
- The `+X` axis points to the forward docking port.
- The angle of a cabin starts at `+Y` and increases in the direction of `+Z`.
- In a room, `u` increases to the right, `v` to the front wall and `w` up from the deck.
- `transform(room, u, v, w, elapsed)` in `station/model.py` gives the position on the station at `elapsed` seconds.

## Decks and access

| Deck | Height from the main floor | Area in each cabin |
|---|---|---|
| Crew | `−4.2 m` | `648 m²` |
| Service | `−7.4 m` | `432 m²` |

- Each cabin has space for eight persons.
- One person has a place in the main room of `B01` and 47 persons have places on the six crew decks.
- On the lower decks, the position along the axis is `a = v − roomOriginY`.
- The axes of the two lifts are at `a = +21 m` and `a = −21 m`.
- The length between the faces of the lifts on each lower deck is `37.6 m`.

## Files in `public/station/`

| File | Contents |
|---|---|
| `model.json` | Source data, positions, results, limits of the study and references. |
| `clearances.json` | The count of parts, the clearance at the solar wings and radiators, and the checks for each room. |
| `drawings.json` | The number, title, group, scale, page and size of each drawing. |
| `drawings/ar-<number>.svg` | One drawing for the screen. |
| `arcadia-a.pdf` | The 19 configuration drawings for print on `A2` paper, with links between pages. |
| `arcadia-habitat.pdf` | The 11 drawings for the crew, the systems and the paths between the lifts. |
| `arcadia-habitat-dxf.zip` | The two DXF files for the lower decks in `m`. |
| `habitat.json` | The floor areas, the paths through the rooms, the positions of the systems and the limits of the checks. |
| `habitat.svg` | The three decks of `A01`. |
| `habitat/ar-<number>.svg` | A drawing from the set for the crew. |
| `arcadia-a-cad.zip` | `arcadia-a.step` with the 3D parts in millimeters and `arcadia-a-parts.csv` with the list of parts in `m`. |
| `arcadia-a-dxf.zip` | 15 DXF files in `m` with layers for the views, dimensions and text. |
| `arcadia.glb` | The exterior model for the 3D viewer. |
| `arcadia.glb.gz` | A copy in `gzip` format. The viewer reads this file when the browser has `DecompressionStream`. |

## Drawings

| Numbers | Contents |
|---|---|
| `AR-000` | The list of drawings. |
| `AR-101` to `AR-106` | The full station, the rotors, the transfer, the spine, the cabin and the assembly sequence. |
| `AR-201` to `AR-206` | A view from above and a cut along the length of each room. |
| `AR-301` to `AR-304` | The orbit, gravity, mass, spin, power, heat and water. |
| `AR-305` | The check results and the tests necessary for the design. |
| `AR-306` | The coordinates, the basis of the study and the references. |
| `AR-400` to `AR-404` | The list of crew drawings, the lifts, the two lower decks, the areas for turns and the references. |
| `AR-411` to `AR-416` | The paths and work areas of the six main rooms. |

## Limits of the checks

- `station/check.py` compares the room vertices with the inside limits of the cabin and the area for each lift.
- The minimum clearances for a room are `0.5 m` at the hull and `0.4 m` at a lift.
- The error in the position of the door or the main object must be less than `0.01 m`.
- The check uses fixed dimensions and does not include changes of shape or errors in the assembly.
- `station/arrangements.py` uses `arcadia_tools.arrangement` to check the areas of the lower decks and the length of each path.
- The width of the path is `1.50 m` and the diameter of a turn is `2.40 m` in the study.
- The checks of the paths do not include the motion of the doors or the crew.
- `station/deck_cad.py` checks a path with a width of `1 m` at each of the 24 doors on the crew deck.
- `station/exchange.py` reads the STEP file again to check the number of parts and the three full dimensions.
- `station/exchange2d.py` reads each DXF file again to check the units, the number of items and the result of the file check.
- The study gives model values for the car, the hull and the light field without a test of these systems in orbit.
