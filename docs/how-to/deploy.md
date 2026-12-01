---
type: how-to
title: Deploy the site
depends: [docs/how-to/prepare-checkout.md, docs/explanation/vite-output.md]
---
# Deploy the site

Use this guide to publish `dist/` to Cloudflare.
`npx wrangler deploy` uploads `dist/`, with the configuration in `wrangler.jsonc` and the cache rules in `public/_headers`.

## Prerequisites

- You installed the pack tools with step 1 of [the guide to serve a new checkout](prepare-checkout.md).
- You have access to the site on Cloudflare.

## Steps

1. Pack the rooms.
   ```sh
   python3 tools/pack.py
   ```
2. Install the packages.
   ```sh
   pnpm install --frozen-lockfile
   ```
3. Make [the Vite output](../explanation/vite-output.md) and the pages.
   ```sh
   pnpm build
   ```
4. Deploy the site.
   ```sh
   npx wrangler deploy
   ```

## Verification

- The output of `wrangler` shows no error.
- The upload does not include the files in `public/.assetsignore`, which `pnpm build` copies to `dist/.assetsignore`.
