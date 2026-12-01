---
type: reference
title: The test map
depends: [docs/reference/browser-scripts.md]
---
# The test map

This reference gives each step of `tools/check.sh` and each browser script that a Playwright spec replaces, and the test that holds its checks.

The `suite` tier runs the Playwright tests.

`tools/check.sh` and the scripts in this map are not in the repository.

See [the browser scripts](browser-scripts.md) for the scripts that are in `tools/docker/`.

| Step or script | Test |
|---|---|
| `python3 tools/content.py` | The `static` tier |
| `python3 -m unittest tools/test_*.py` | The `static` tier |
| `python3 tools/site.py` | The `static` tier, and the setup of `e2e` |
| `page.mjs /blog/<slug>/` | `tests/e2e/specs/page.spec.ts` |
| `page.mjs /about/ /portfolio/ /experience/ /contact/` | `tests/e2e/specs/page.spec.ts` |
| `page.mjs /portfolio/<slug>/` | `tests/e2e/specs/page.spec.ts` |
| `plaincheck-selftest.mjs` | `tests/e2e/specs/plaincheck.spec.ts` |
| `plainpage.mjs` | `tests/e2e/specs/plainpage.spec.ts` |
| `opening.mjs all` | `tests/e2e/specs/opening.spec.ts` (`@timing`) |
| `turn.mjs all` | `tests/e2e/specs/turn.spec.ts` (`@timing`) |
| `endpoints.mjs` | `tests/e2e/specs/endpoints.spec.ts` |
| `errs.mjs`, for 6 paths | `tests/e2e/specs/errs.spec.ts` |
| `view.mjs` | `tests/e2e/specs/view.spec.ts` |
| `rooms.text.mjs`, for `desktop` and `phone` | `tests/e2e/specs/rooms.text.spec.ts` |
| `rooms.others.mjs`, for `desktop` and `phone` | `tests/e2e/specs/rooms.others.spec.ts` |
| `hostile.mjs` | `tests/e2e/specs/hostile.spec.ts` |
| `contact.mjs desktop`, `contact.mjs phone`, `contact.mjs reduced` | `tests/e2e/specs/contact.spec.ts` |
| `history.mjs` and `writing-alias.mjs` | `tests/e2e/specs/history.spec.ts` |
| All items of `hud.mjs all` | `tests/e2e/specs/hud.glyph.spec.ts` (`@timing`). `hud.spec.ts` and `picks.spec.ts` also hold the items 4 and 7, and the lock. |
| `cue.mjs all`, parts `C` and `D` | `tests/e2e/specs/cue.spec.ts` (`@timing`). `picks.spec.ts` also holds part `C`. |
| `library.mjs all` | `tests/e2e/specs/library.spec.ts` |
| `rooms.read.mjs all` | `tests/e2e/specs/rooms.read.spec.ts` |
| `rooms.cross.mjs`, for `desktop` and `phone` | `tests/e2e/specs/rooms.cross.spec.ts` |
| `rooms.deeplink.mjs`, for `desktop` and `phone` | `tests/e2e/specs/rooms.deeplink.spec.ts` |
| `deeplink.mjs` with the first post, at 1280 × 720 and 390 × 844 | `tests/e2e/specs/deeplink.spec.ts`, in the projects `desktop` and `phone` |
| `drone.mjs` | `tests/e2e/specs/drone.spec.ts`, in the project `desktop` |
| `layers.mjs` | `tests/e2e/specs/layers.spec.ts`, in the project `desktop` |
| `devgate.mjs` | `tests/e2e/specs/devgate.spec.ts`, in the project `desktop` |
| `ringline.mjs`, `door.mjs`, `tour.mjs` | `tests/e2e/specs/doors.spec.ts`, in the project `desktop`. The scripts only wrote the result, and the spec checks it. |

- Each spec of a script in this map keeps the words of each check of that script. The spec fails when a check fails, and it gives the words of each check that failed.
- `tests/e2e/helpers/kit.ts` holds the list of checks and the functions of `rooms.kit.mjs` and `r2.kit.mjs` that these specs use. It calls `StationPage` and `ReaderPage`.
- In the other Playwright specs, `tests/e2e/fixtures/site.ts`, `tests/e2e/pages/station.ts` and `tests/e2e/serve.mjs` replace `rooms.kit.mjs`, `r2.kit.mjs` and `serve.mjs` of `tools/docker/`.
