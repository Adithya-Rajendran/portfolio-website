---
type: how-to
title: Deploy the site
depends: [docs/how-to/prepare-checkout.md, docs/explanation/vite-output.md]
---
# Deploy the site

Use this guide to deploy the site with Workers Builds.
When you push a commit to the production branch, Workers Builds runs two commands on Cloudflare.
`bash tools/ci/cf-build.sh` installs the pack tools, packs the rooms and makes [the Vite output](../explanation/vite-output.md) and the pages in `dist/`.
`npx wrangler deploy` uploads `dist/`, with the configuration in `wrangler.jsonc` and the cache rules in `public/_headers`.

## Prerequisites

- You have access to the Worker `portfolio-v2` on Cloudflare.
- Workers Builds connects the Worker to the repository.

## Steps

1. Open **Settings** > **Build** of the Worker `portfolio-v2` on Cloudflare.
2. Set the build command to `bash tools/ci/cf-build.sh`.
3. Set the deploy command to `npx wrangler deploy`.
4. Set the root directory to `/`.
5. Add the build variable `SKIP_DEPENDENCY_INSTALL` with the value `1`.
6. Set the production branch.
7. Push a commit to the production branch.

## Verification

- The log of Workers Builds shows `cf-build: done`.
- The log of `npx wrangler deploy` shows the two routes in `wrangler.jsonc`.
- The upload does not include the files in `public/.assetsignore`, which `pnpm build` copies to `dist/.assetsignore`.

## Troubleshooting

- The log shows `does not have the pinned SHA-256`: the hash of a tool file is not the hash in `tools/get-pack-tools.sh`. Do not change the hash before you examine the new file.
- Workers Builds stops after 20 minutes: deploy `dist/` from [a new checkout](prepare-checkout.md) with `npx wrangler deploy`.
