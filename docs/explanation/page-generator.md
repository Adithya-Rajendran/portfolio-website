---
type: explanation
title: The page generator
depends: [docs/reference/content-sources.md, docs/reference/generator-output.md]
---
# The page generator

The page generator is the TypeScript in `src/pages/site/`, and `pnpm pages` runs it.
It reads [the content](../reference/content-sources.md) with `tools/site_data.py`, and it writes the pages, the JSON files and the endpoints of the site.
`src/pages/site/extras.tsx` writes the feed, the sitemap and the links for agents.
`src/pages/site/reading.ts` makes Markdown from the same article data that the reader uses.

Git does not keep the files that it writes.
It writes into the directory of `--out`: `public/` by default, and `dist/` in `pnpm build`.
[The output of the page generator](../reference/generator-output.md) gives the files that it writes and the rules that the output obeys.

Solid makes the HTML before a visitor requests it.
The browser can read this HTML before it loads the scripts.

## How it makes a page

The portfolio uses the shell of `--shell`.
For local work the file is `index.html`, and for `pnpm build` the file is `dist/index.html`.
The generator writes the home page in place of the shell in the output only with `--home`.
The generator checks for both original marks in the shell before it makes each page.

The page of the study uses `station/index.html` next to that shell or, without that file, the copy in the repository.
The study reads `model.json` and `drawings.json` from `public/station/`.
The generator keeps the other files of the model and drawings.

For each page, the generator changes the title and replaces `<!--site:head-->` with the tags of the head.
It replaces `<!--site:page-->` with the navigation and the content.
The home page has the view from orbit.
The pages of rooms and articles have a button for the 3D view.
The study has `<main id="guide">` and the dialogs of the viewers.

## What it removes

The directory of `--out` also holds files that no tool writes, so the generator removes only the files that it wrote.

- It keeps the list of all files of its last run in `.generated-files` in that directory.
- A later run removes the files on that list that it does not make again if the path is in `OWNED`.
- `OWNED` includes `blog/`, `portfolio/`, `about/`, `experience/`, `contact/`, `media/`, `profile.json`, `station/index.html` and `station/index.md`.
- Only the generator writes in `blog/`, so it removes all other files in `blog/` too.
