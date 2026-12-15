---
type: tutorial
title: Change the words of the Atrium
depends: [docs/how-to/prepare-checkout.md, docs/reference/content-json.md, docs/how-to/develop.md]
---
# Change the words of the Atrium

In this tutorial, you start the site on your computer and change the large words of the Atrium.
At the end, the Atrium shows the words that you wrote.

## Before you start

- You have a checkout of the repository.
- The computer has the programs that [the guide to work on the site](../how-to/develop.md#prerequisites) gives.
- You packed the rooms with steps 1 and 2 of [the guide to serve a new checkout](../how-to/prepare-checkout.md).

## Start the site

1. Install the packages.
   ```sh
   pnpm install --frozen-lockfile
   ```
2. Start the server of Vite.
   ```sh
   pnpm dev
   ```
3. Open `/?view=3d` at the address of Vite in a browser.

The Atrium shows the name `Adithya Rajendran`.

## Change the words

1. Open the file `public/content.json` in a text program.
2. Find the list `headline` of the room `lobby`.
3. Replace the name in the list with your words.
   ```json
   "headline": ["Hello", "from the station."],
   ```
4. Write the change to the file.
5. Load the page in the browser again.

## Put back the original words

1. Replace your lines with the original name.
   ```json
   "headline": ["Adithya Rajendran"],
   ```
2. Write `public/content.json`.
3. Load the Atrium again.

## Result

The site runs on your computer from your checkout.
You can change the words of a room in `public/content.json`, and see the change in the browser.
[The content file of the rooms](../reference/content-json.md) gives more keys of the file.
[The guide to work on the site with the server of Vite](../how-to/develop.md) tells how to see changes to the scripts.
