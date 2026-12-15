---
type: reference
title: The endpoints
depends: [docs/reference/blog-pages.md, docs/reference/agent-tools.md]
---
# The endpoints

This reference gives the static files that the site serves next to the pages.

`src/pages/site/extras.tsx` writes `feed.xml`, `sitemap.xml`, `llms.txt` and the résumé when the page generator runs.

## Images and files of the projects and the profile

- The generator writes the images of a project and the badges and logos of the profile to `/media/`.
- These images follow the rules of [the images of a post](blog-pages.md#images-and-files-of-a-post).
- For logos and badges the possible additional sizes are 64, 112 and 160 px.
- The value of `sizes` for a logo is `44px` and for a badge it is `52px`.
- The generator copies the files that a project or the profile links to `/blog/files/<original name>`.

## Files

| File | Contents |
|---|---|
| `sitemap.xml` | The home page, `/blog/` and the posts, then `/about/`, `/portfolio/`, each project in the order of `/portfolio/`, `/experience/`, `/contact/` and `/station/`. Only `/blog/` and the posts can have a `<lastmod>` date. |
| `llms.txt`, `llms-full.txt`, `pages.json` and the `index.md` files | [The files for agents](agent-tools.md#files). |
| `feed.xml` | The feed of the posts. |
| `public/_headers` | Git keeps this file. See the cache rules below. |
| `public/robots.txt` | Git keeps this file. |

## Cache rules

| Paths | `Cache-Control` |
|---|---|
| `/assets/*` | `public, max-age=31536000, immutable` |
| `/assets/*/scene.json` | `no-cache`, in place of the rule of `/assets/*` |
| `/app/*` | `public, max-age=31536000, immutable` |
| `/vendor/*` | `public, max-age=2592000` |
| `/flight/*`, `/station/drawings/*`, `/station/arcadia.glb`, `/station/arcadia.glb.gz` | `public, max-age=86400` |
| `/arrival/*` | `public, max-age=604800` |
| `/`, `/station/`, `/station/:file.json`, `/pages.json`, `/llms-full.txt` | `no-cache` |
| `/index.md`, `/:section/index.md`, `/:section/:slug/index.md` | `no-cache` |
| The `article.json` file of each article or list | `no-cache` |
| `/blog/, /blog/:slug/, /blog/index.json, /portfolio/, /portfolio/:slug/, /portfolio/index.json, /about/, /experience/, /contact/, /profile.json, /resume/*` | `no-cache` |
| `/blog/media/*.webp`, `/media/*.webp` | `public, max-age=31536000, immutable` |
| `/feed.xml, /sitemap.xml, /llms.txt, /robots.txt` | `public, max-age=3600` |

- `public/_headers` gives these rules to Cloudflare. `pnpm build` copies it to `dist/_headers`.
- The rule of `scene.json` removes `Cache-Control` from the general rule of `/assets/*`.
- The `Link` of each HTML page names the Markdown file and `/llms.txt`.
- For each `index.md`, `Content-Type` is `text/markdown; charset=utf-8` and `Link` gives the canonical page.
- A social card and a file of a post keep their original names, so Cloudflare gives them its default rule.
