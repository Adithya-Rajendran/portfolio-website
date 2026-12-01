---
type: explanation
title: The suite
depends: [docs/reference/e2e-files.md, docs/reference/e2e-map.md]
---
# The suite

The suite is the `suite` tier. It runs the same Playwright tests as the `e2e` tier, which are all the browser checks of the site.
A Playwright spec holds each check of the browser scripts that the suite used before, so one runner shows all failures.
[The test map](../reference/e2e-map.md) gives these scripts and the specs that hold their checks.

## Sequence

- First, the suite installs the packages and runs `pnpm build`. Then Playwright serves `dist/` in a container.
- Then it runs the specs without `@timing` in parallel.
- Last, it runs the specs with `@timing` one at a time, because other work on the host can change their times. The checks of motion and stillness are in these specs.
- [The Playwright tests](../reference/e2e-files.md) gives the projects and the files of the tests.