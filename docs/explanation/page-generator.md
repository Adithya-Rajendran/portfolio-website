---
type: explanation
title: The page generator
depends: [docs/reference/content-sources.md, docs/reference/generator-output.md]
---
# The page generator

The page generator is the TypeScript in `src/pages/site/`, and `pnpm pages` runs it.
It reads [the content](../reference/content-sources.md) through `tools/content.py`, and it writes the pages, the JSON files and the endpoints of the site.
`src/pages/site/extras.tsx` writes the endpoints.
Git does not keep the files that it writes.
It writes into the directory of `--out`: `public/` by default, and `dist/` in `pnpm build`.
[The output of the page generator](../reference/generator-output.md) gives the files that it writes and the rules that the output obeys.

Solid makes the HTML of each page.
A page does not load a script from Solid.

## How it makes a page

The shell is the file of `--shell`: `index.html` by default, and `dist/index.html` in `pnpm build`.
Each page is the shell with three changes, and the other bytes of the shell do not change:

- The text of the `<title>` element changes.
- The tags of the head of the page replace `<!--site:head-->`.
- `<main id="page">…</main>` replaces `<!--site:page-->`.

The shell has `<base href="/">`, so each URL that the generator writes starts with `/`.

## What it removes

The directory of `--out` also holds files that no tool writes, so the generator removes only the files that it wrote.

- It keeps the list of all files of its last run in `.generated-files` in that directory.
- A later run removes the files on that list that it does not make again, but only under `blog/`, `portfolio/`, `about/`, `experience/`, `contact/`, `media/` and `profile.json`.
- Only the generator writes in `blog/`, so it removes all other files in `blog/` too.
