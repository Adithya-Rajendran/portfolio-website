---
type: reference
title: The test map
depends: [docs/reference/browser-scripts.md]
---
# The test map

This reference gives each step of `tools/check.sh` and the test that holds it.

`tools/check.sh` runs only the scripts of the row before the last row, and part `D` of `cue.mjs all`.

The other scripts are not in the repository.

See [the browser scripts](browser-scripts.md) for what each script tests.

| Step or script of `tools/check.sh` | Test |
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
| The items 4 and 7 of `hud.mjs all`: the names, the verbs and the hint | `tests/e2e/specs/hud.spec.ts` |
| The lock and the stillness of the display, before in `hud.mjs all` | `tests/e2e/specs/picks.spec.ts` |
| `contact.mjs desktop`, `contact.mjs phone`, `contact.mjs reduced` | `tests/e2e/specs/contact.spec.ts` |
| `cue.mjs all`, part `C` (the cue) | `tests/e2e/specs/picks.spec.ts`. `tools/check.sh` also runs the script for part `D`, the errand of the drone. |
| `history.mjs` and `writing-alias.mjs` | `tests/e2e/specs/history.spec.ts` |
| `hud.mjs all` (the other items), `library.mjs all`, `drone.mjs`, `rooms.read.mjs all`, `rooms.cross.mjs`, `rooms.deeplink.mjs`, `deeplink.mjs`, `layers.mjs`, `devgate.mjs` | No spec. The script in `tools/docker/` is the test. |
| `ringline.mjs`, `door.mjs`, `tour.mjs` | No spec, and `tools/check.sh` does not run the script. |

- In the Playwright specs, `tests/e2e/fixtures/site.ts`, `tests/e2e/pages/station.ts` and `tests/e2e/serve.mjs` replace `rooms.kit.mjs`, `r2.kit.mjs` and `serve.mjs` of `tools/docker/`.
