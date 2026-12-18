---
type: how-to
title: Deploy the site
depends: [docs/how-to/prepare-checkout.md, docs/explanation/vite-output.md, docs/reference/review-pages.md]
---
# Deploy the site

Use this guide to publish the contents of `dist/` to `portfolio-v2` on Cloudflare.
The file `wrangler.jsonc` selects the site and the directory.
Cloudflare serves only static files for this site.
The build copies `public/_headers` and `public/.assetsignore` to `dist/`.
The file `_headers` sets the cache rules.
The file `.assetsignore` lists the files that `wrangler` does not upload.

## Prerequisites

- You have Node 24 and the version of `pnpm` in `package.json`.
- You installed the pack tools in step 1 of [Serve a new checkout](prepare-checkout.md).
- You can deploy `portfolio-v2` on Cloudflare.
- Keep tokens outside the checkout and the command history.
- For deployment without a browser, set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the environment of the CI host.
- Keep local test tools and their output outside `public/` and `dist/`.

## Steps

1. Install the packages from the lock file.
   ```sh
   pnpm install --frozen-lockfile
   ```
2. Pack the six rooms from `assets-src/`.
   ```sh
   python3 tools/pack.py
   ```
3. Make [the Vite output](../explanation/vite-output.md) in `dist/`.
   ```sh
   pnpm build
   ```
4. Check that `dist/.assetsignore` includes the [review pages](../reference/review-pages.md) and `/app/*.map`.
5. Check the build without an upload.
   ```sh
   pnpm qa:assets
   npx wrangler deploy --dry-run
   ```
6. Give `wrangler` access in the browser if you do not use a token.
   ```sh
   npx wrangler login
   ```
7. Check your access to Cloudflare.
   ```sh
   npx wrangler whoami
   ```
8. Record the `version_id` that serves `100%` of the requests in the current deployment.
   ```sh
   npx wrangler deployments list --json
   ```
9. Deploy the site.
   ```sh
   npx wrangler deploy
   ```

## Verification

- The new version of `portfolio-v2` serves `100%` of the requests in `npx wrangler deployments list --json`.
- The browser shows the home page at `/` and the drawings at `/station/`.
- Open `/?view=3d` in a browser with WebGL 2.
- Select each room in the navigation.
- Compare `v` and `model_v` in each `/assets/<room>/scene.json` with the values in `dist/assets/<room>/scene.json`.
- The server returns `404` for `/asset.html`, `/blueprint.html` and `/lighting-review/`.
- The server returns `404` for a file from `dist/app/review/` at the same path under `/app/review/`.

## Troubleshooting

If the new version fails, deploy the version that you recorded in step 8.

```sh
npx wrangler rollback <version-id>
```

Check that the recorded version serves `100%` of the requests.
Repeat the browser checks in [Verification](#verification).
