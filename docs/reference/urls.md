---
type: reference
title: The addresses of the site
depends: [docs/reference/rooms.md, docs/reference/room-pages.md, docs/reference/endpoints.md, docs/reference/agent-tools.md, docs/explanation/page-modes.md]
---
# The addresses of the site

This reference gives the paths that the site serves and the paths of the first version of the site that go to a new place.

## Paths

| Path | Contents |
|---|---|
| `/` | The Atrium in 3D or the standard home page. |
| `/?view=orbit` | The exterior of the station with links to the rooms and the work of the owner. |
| `/station/` | The design study with a 3D viewer and drawings. |
| `/about/`, `/portfolio/`, `/experience/`, `/contact/` | The other rooms. See [the rooms](rooms.md). |
| `/portfolio/<slug>/` | A project of Fabrication. See [the pages of the rooms](room-pages.md). |
| `/blog/` | The Library, with the list of posts in the page |
| `/blog/<slug>/` | The full post in HTML. |
| `/blog/media/<name>`, `/blog/files/<name>` | The images and the files of the posts |
| `/media/<name>` | The images of the projects and of the profile |
| `/feed.xml`, `/sitemap.xml`, `/robots.txt`, `/llms.txt` | The static endpoints. See [the endpoints](endpoints.md). |
| `/index.md`, `/pages.json`, `/llms-full.txt` | [The files for agents](agent-tools.md). |
| `/resume/<file>.pdf` | The résumé that the profile names |

## Rules

- The canonical path of an HTML page ends with `/`.
- The canonical origin is `content.SITE` in `tools/content.py`.
- For the portfolio, each path names a room or an article in a room.
- The query `?view=read` gives the standard page at the current address.
- The query `?view=3d` requests the room in 3D.
- After `2D view`, addresses with `?view=3d` or `?view=orbit` keep [the standard page](../explanation/page-modes.md#the-return-to-the-standard-page).
- In 3D, `/portfolio/?view=3d&model=<slug>` opens Fabrication with the exhibit of that project in focus.
- With `&try=1`, the exhibit also opens the controls of the test for the project.
- The value of `model` is the slug of one of the five exhibits in `src/content/locations.ts`.
- `Back` while the exhibit loads removes `model` from the current history entry.
- Links between rooms keep `view=3d` if it is in the address and remove `model`.
- A fragment of an address is a place in a page. After the path of a room other than the Atrium, it also names an article, for example `/about/#focus`.
- The query `?room=<id>` has no effect on the path or the first view.
- In 3D, a new article gives one new address in the history of the browser. To go to a different section of the open article replaces the address.
- Back and Forward open the room, the article or the section of the address at once, and the camera does not fly.
- After a link to another room or article, Back opens the source text at the same scroll position.
- The reader gives focus to the link, also in the list of projects and the text of `About`.
- A direct link to `/portfolio/` or `/about/` in 3D opens the room with the reader closed.

## Paths of the first version

`src/pages/site/extras.tsx` writes `public/_redirects`, because the file name of the résumé comes from the data.

| First path | New path |
|---|---|
| `/blog/tags/*` | `/blog/` |
| `/resume`, `/resume/` | `/resume/<file>.pdf` |
| `/resume/view`, `/resume/view/` | `/resume/<file>.pdf` |
| `/resume/download`, `/resume/download/` | `/resume/<file>.pdf` |

- `/about`, `/contact` and `/portfolio/*` are pages, so `_redirects` has no rule for them.
- The site does not serve `/studio`, `/api/contact`, `/openapi.json` and `/.well-known/api-catalog`.
