---
type: reference
title: The rooms
depends: [docs/reference/room-pages.md, docs/reference/blog-pages.md, docs/reference/review-pages.md]
---
# The rooms

This reference gives the cabin, drawing, identifier, path and Blender script of each room.

| Cabin | Drawing | Identifier | Path | Room | Blender script |
|---|---|---|---|---|---|
| `A01` | `AR-201` | `lobby` | `/` | Atrium | `blender/build_scene.py` |
| `A02` | `AR-202` | `projects` | [`/portfolio/`](room-pages.md#portfolio) | Fabrication Bay | `blender/room_projects.py` |
| `A03` | `AR-203` | `writing` | [`/blog/`](blog-pages.md#the-list-page) | Library | `blender/room_writing.py` |
| `B01` | `AR-204` | `about` | [`/about/`](room-pages.md#about) | Observation Lounge | `blender/room_about.py` |
| `B02` | `AR-205` | `experience` | [`/experience/`](room-pages.md#experience) | Navigation | `blender/room_experience.py` |
| `B03` | `AR-206` | `comms` | [`/contact/`](room-pages.md#contact) | Communications | `blender/room_comms.py` |

- The letter in the cabin code gives the rotor.
- The path names a room and the query `?view=3d` selects the view in the room.
- A move between rooms in the 3D view keeps the same document in the browser.
- The identifier is the name of the directory of the room in `assets-src/` and in `public/assets/`.
- `blender/build_scene.py` also makes the kit that the other rooms share.
- [The review pages and the data files](review-pages.md) give the parts and the models of each room.
