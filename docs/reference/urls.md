---
type: reference
title: The addresses of the site
depends: [docs/reference/rooms.md, docs/reference/room-pages.md, docs/reference/endpoints.md]
---
# The addresses of the site

This reference gives the paths that the site serves and the paths of the first version of the site that go to a new place.

## Paths

| Path | Contents |
|---|---|
| `/` | The Atrium |
| `/about/`, `/portfolio/`, `/experience/`, `/contact/` | The other rooms. See [the rooms](rooms.md). |
| `/portfolio/<slug>/` | Fabrication, with that project open. See [the pages of the rooms](room-pages.md). |
| `/blog/` | The Library, with the list of posts in the page |
| `/blog/<slug>/` | The Library, with that post open. The HTML of the page contains the article. |
| `/blog/media/<name>`, `/blog/files/<name>` | The images and the files of the posts |
| `/media/<name>` | The images of the projects and of the profile |
| `/feed.xml`, `/sitemap.xml`, `/robots.txt`, `/llms.txt` | The static endpoints. See [the endpoints](endpoints.md). |
| `/resume/<file>.pdf` | The résumé that the profile names |

## Rules

- A canonical path ends with `/`.
- The canonical origin is `content.SITE` in `tools/content.py`.
- The path names the room. A path under the path of a room names an article in that room.
- A fragment of an address is a place in a page. After the path of a room other than the Atrium, it also names an article, for example `/about/#focus`.
- The query `?room=<id>` names no room on any host. An address with this query opens the room of its path, and the address does not change.
- To open an article writes one new address to the history of the browser. To go to a different section of the open article replaces the address.
- Back and Forward open the room, the article or the section of the address at once, and the camera does not fly.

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
