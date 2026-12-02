---
type: explanation
title: The suite
depends: [docs/reference/e2e-files.md, docs/reference/e2e-map.md]
---
# The suite

The suite is the `suite` tier. It runs the checks of the `static` tier, and then the Playwright tests of the `e2e` tier, which are all the browser checks of the site.
One `suite` job does the work of a `static` job and an `e2e` job, so for a change that must have both tiers, start only the suite.
A Playwright spec holds each check of the browser scripts that the suite used before, so one runner shows all failures.
[The test map](../reference/e2e-map.md) gives these scripts and the specs that hold their checks.

## Sequence

- First, the suite runs the checks of the `static` tier. If a check fails, the suite continues, and it fails at the end.
- Then it installs the packages and runs `pnpm build`. Then Playwright serves `dist/` in a container.
- Then it runs the specs without `@timing` and `@engines` in parallel.
- Then it runs the `@engines` specs one at a time. These are the keyboard tests in Firefox and WebKit. They are slow, and when they run together, their rooms do not load in time.
- Last, it runs the specs with `@timing` one at a time, because other work on the host can change their times. The checks of motion and stillness are in these specs.
- [The Playwright tests](../reference/e2e-files.md) gives the projects and the files of the tests.
