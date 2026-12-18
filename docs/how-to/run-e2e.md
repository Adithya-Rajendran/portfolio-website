---
type: how-to
title: Run the Playwright tests
depends: [docs/reference/e2e-files.md, docs/how-to/run-tier.md, docs/how-to/prepare-checkout.md]
---
# Run the Playwright tests

Use this guide to run [the Playwright tests](../reference/e2e-files.md) from a new checkout.

## Prerequisites

- The checkout has the packages and rooms from steps 1 to 3 of [Serve a new checkout](prepare-checkout.md).
- The browser can use WebGL 2.
- The local server uses a free port.

## Steps

1. Install the three browsers for this version of Playwright.
   ```sh
   pnpm exec playwright install chromium firefox webkit
   ```
2. Make the site for the tests.
   ```sh
   pnpm build
   ```
3. Run the local checks.
   ```sh
   pnpm qa
   ```

## Verification

- The first run shows `57 passed, 0 skipped, 0 other, 0 repeated`.
- The other runs show no failures.
- Each of the six rooms has a view in `.qa360/`.

## Troubleshooting

- If the checkout has `node_modules/`, check `pnpm config get store-dir` and `pnpm config get node-linker` before you install packages.
- For only the first 57 checks, use `pnpm qa:first`.
- For one spec, use `pnpm test:e2e --project=desktop holograms.spec.ts`.
- For the first report, use `pnpm exec playwright show-report playwright-report/first`.
- For the list of tests, use `pnpm test:e2e --list`.

## Next steps

- For all screen sizes and the two sets of turns, use `pnpm qa --full` in step 3.
- For the public site, use `pnpm qa:live` with the same build in `dist/`.

## Additional resources

- To run the tests on the CI host, [run the tier](run-tier.md) `e2e`.
