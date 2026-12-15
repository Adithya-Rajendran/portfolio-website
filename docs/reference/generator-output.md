---
type: reference
title: The output of the page generator
depends: [docs/reference/blog-pages.md, docs/reference/room-pages.md, docs/reference/page-head.md, docs/reference/site-json.md, docs/reference/endpoints.md, docs/reference/agent-tools.md, docs/reference/station-model.md]
---
# The output of the page generator

This reference gives the files that the page generator (`src/pages/site/`) writes and the rules that its output obeys.

## Files

| Output | Reference |
|---|---|
| `index.html`, with `--home` | The home page with the view from orbit, the work of the owner and links to the rooms. |
| `station/index.html` | The page of [the station model and drawings](station-model.md). |
| `pages.json`, `index.md` of each page, `llms.txt`, `llms-full.txt` | [The files for agents](agent-tools.md#files). |
| `blog/`: the list of posts, a page for each post, `index.json`, and their images and files | [The pages of the Library](blog-pages.md) |
| `about/`, `portfolio/`, `experience/`, `contact/` | [The pages of the rooms](room-pages.md) |
| The tags in the head of each page | [The head of a page](page-head.md) |
| `portfolio/index.json`, `profile.json`, and `article.json` in the directory of each page that has an article | [The reference of the JSON files](site-json.md) |
| `media/`, `feed.xml`, `sitemap.xml`, `_redirects`, `resume/` | [The reference of the endpoints](endpoints.md) |

## Rules

- Two runs give the same files.
- The generator writes only inside `--out`.
- A mistake in any part of the content stops the run before it writes a file.
- The generator escapes each text from the data for HTML.
- The only inline `<script>` that it writes is the JSON-LD, in which each `<` is `\u003c`.
- It permits only the links that start with `http:`, `https:`, `mailto:` or `/`. Other links change to their text, with no link. External links have `target="_blank" rel="noopener"`.
- A link to a project goes to the page of the project, `/portfolio/<slug>/`.
- The ids of the headings of a page are unique. No id is an id of the shell or of `RUNTIME_IDS` in `src/pages/site/ids.ts`, and no id starts with a text of `RESERVED_PREFIXES` in the same file.
