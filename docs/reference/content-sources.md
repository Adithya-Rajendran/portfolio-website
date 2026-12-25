---
type: reference
title: The content sources
depends: [docs/reference/post-file.md, docs/reference/project-file.md, docs/reference/profile-file.md, docs/reference/sanity-archive.md, docs/reference/content-json.md]
---
# The content sources

This reference gives the files of the content and the parser that reads them.

- The posts, the projects and the profile are in `data/`.
- [The content file of the rooms](content-json.md), `public/content.json`, gives the words for the 3D rooms.
- `src/pages/site/home.tsx` gives the text of the home page that does not come from the profile, projects or posts.
- `station/design.json` gives the names, positions and use of the cabins in the design study.

## The files that you change

| File | Contents | Format |
|---|---|---|
| `data/posts/<slug>.md` | One post | [The post file](post-file.md) |
| `data/projects/<slug>.md` | One project | [The project file](project-file.md) |
| `data/profile.json` | The profile | [The profile file](profile-file.md) |
| `data/resume/` | The current résumé | The PDF file name is the public file name. |
| `data/assets/images/` | The images that the posts, the projects and the profile use | The file name is `<sha1>-<w>x<h>.<ext>`. |
| `data/assets/files/` | The files that the posts, the projects and the profile use | The file name is `<sha1>.<ext>`. `data/assets/files.json` gives the original name of each file. |

## The parser

- `tools/content.py` is the only parser of the content files, so the format has one definition.
- Its functions are `load_posts()`, `load_projects()` and `load_profile()`, and its constants are `SITE` and `DATA`.
- The file name of a post or a project is its slug.
- A mistake in a file is a `ContentError` that names the file and the field.
- `python3 tools/content.py` lists the posts and the projects, and tells if the profile is correct, or what is incorrect in a file.

## The archive

- The files `data/posts/<slug>.json`, `data/projects/<slug>.json` and `data/profile/profile.json` are an archive from Sanity, which [the Sanity archive](sanity-archive.md) gives.
