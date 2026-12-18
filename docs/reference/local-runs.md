---
type: reference
title: Local runs of the tiers
depends: [docs/reference/ci-tiers.md]
---
# Local runs of the tiers

This reference gives the commands and the environment variables for [the check tiers](ci-tiers.md) on a local machine, without `CI_HOME` or an external server.

## Commands

```bash
tools/ci/run.sh static
tools/ci/run.sh build
tools/ci/run.sh unit
tools/ci/run.sh component
tools/ci/run.sh e2e
tools/ci/run.sh smoke
tools/ci/run.sh script rooms.mjs
tools/ci/run.sh snap s1 "lobby-hero=/?shot=hero&scale=1&tier=0&chand=30&rollat=45"
tools/ci/run.sh pdiff /path/to/s1 /path/to/s2
tools/ci/run.sh pictures
tools/ci/run.sh pictures --against origin/prog/ws-infra
```

## Local review of the site

The commands use the output of `pnpm build`, the packed rooms and Chromium for Playwright.

| Command | Result |
|---|---|
| `pnpm qa:360 --quick` | Images of each room and a full turn from one position. |
| `pnpm qa:360` | The images and two camera paths in each room. |
| `pnpm qa:360 --motion` | One `MP4` of each room at half speed during a change of camera angle. In the `JSON` file, `animationMs` gives the frame times of the browser. The frame times of the film are in `captureMs`. |
| `pnpm qa:360 --motion --graphics quality` | A half-speed film at `Quality`. Use `--graphics` with `auto`, `performance` or `balanced` for the other settings. |
| `pnpm qa:360 --presets` | A control in `index.html` to compare the same view at each setting. The file `presets.json` gives frame times during a camera turn and in groups of four frames. It also gives the size of the room files and changes of light. |
| `pnpm qa:360 --presets --rotation` | A full camera turn at each setting with the same time for all 720 frames. The `rotation` field gives the change in light for each group of eight frames. `--rotation` is also available with `--stability`. |
| `pnpm qa:360 --presets --screen hidpi` | A window of `1280 × 720` with two device pixels for each `CSS` pixel in each direction. |
| `pnpm qa:360 --presets --screen uhd` | A window of `1920 × 1080` with a screen resolution of `3840 × 2160`. |
| `pnpm qa:360 --presets --screen phone` | A touch screen of `390 × 844` with three device pixels for each `CSS` pixel in each direction. |
| `pnpm qa:360 --presets --gpu high` | The same checks with a request for a high performance GPU. |
| `pnpm qa:360 --stability` | The change in light along the same camera path at two levels of quality in each room. |
| `pnpm qa:360 --stability --bearings` | The same check with slow and fast turns at eight angles in each room. |
| `pnpm qa:360 --stability --compare <directory>` | The change in % from `<directory>/stability.json` for each camera path. |
| `pnpm qa:360 --holograms` | One `MP4` of all six rooms with the room controls, a project test and the reader. |
| `pnpm qa:360 --interface` | Checks and images of the controls at three window sizes. |
| `pnpm qa:360 --interface --all-sizes` | The same checks at eight window sizes from `320 × 568` to `2160 × 900`. |
| `pnpm qa:360 --interface --compare <directory>` | The same views with a control to compare them with the images in `<directory>`. |

The default output is a new directory in `.qa360/`.

The file `index.html` of `--interface` shows the images without a server.

The file `results.json` gives the checks and the hashes of the images.

The commands for `MP4` files use `FFmpeg` with `libx264`.

## Environment variables

| Variable | Use |
|---|---|
| `ASSETS` | The path of the packed rooms. Without it, the tools use `$ROOT/public/assets`. If that directory is not there, a Git worktree uses `public/assets` of the main checkout. |
| `ORIGIN` | An external origin, for example `http://host:8080`. Without it, the Docker tools mount `$ROOT/dist` and `$ASSETS`, and serve the checkout inside the container with `node serve.mjs /site 8080`. |
| `OUT` | The directory for the screenshots and the output. The default is `$CI_JOB/out` in CI, `/tmp/arcadia-ci-out` for `run.sh`, `/tmp/dtest` for `dtest.sh`, `/tmp/dshot` for `dshot.sh`, `/tmp/snap` for `dsnap.sh` and `/tmp/detsnap/<name>` for `detsnap.sh`. |
| `SNAP` | The base directory of `tools/pdiff.sh`. The default is `/tmp/detsnap`. |
| `PLAYWRIGHT_IMAGE`, `PLAYWRIGHT_E2E_IMAGE` | The Docker images of the browser scripts and of the `e2e` tier. The default values are `mcr.microsoft.com/playwright:v1.64.1-noble` and `mcr.microsoft.com/playwright:v1.65.1-noble`. |

- All Docker tools mount `lobby_pw_modules:/w:ro` as read only.
- Each container copies `/work/*.mjs` into a different temporary directory, so two runs at the same time do not write over the scripts of each other.
