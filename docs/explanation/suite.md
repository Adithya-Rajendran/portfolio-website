---
type: explanation
title: The suite
depends: [docs/reference/e2e-files.md, docs/reference/e2e-map.md]
---
# The suite

The `suite` tier runs the browser checks before the `static` checks.
One `suite` job does the work of a `static` job and an `e2e` job, so for a change that must have both tiers, start only the suite.
A Playwright spec holds each check of the browser scripts that the suite used before, so one runner shows all failures.
[The test map](../reference/e2e-map.md) gives these scripts and the specs that hold their checks.

## Sequence

- First, the suite installs the packages and makes the site. Playwright serves the files in a container.
- The 57 checks of the page layer and the holograms run first. A failure stops the job before the long tests.
- Then the other tests without `@timing` and `@engines` run in parallel.
- Then it runs the `@engines` specs one at a time. These are the keyboard tests in Firefox and WebKit. They are slow, and when they run together, their rooms do not load in time.
- Then it runs the specs with `@timing` one at a time, because other work on the host can change their times. The checks of motion and stillness are in these specs.
- The last part is the `static` tier if all browser tests pass.
- [The Playwright tests](../reference/e2e-files.md) gives the projects and the files of the tests.
