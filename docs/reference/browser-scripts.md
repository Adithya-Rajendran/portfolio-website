---
type: reference
title: The browser scripts
depends: [docs/reference/lighting-checks.md]
---
# The browser scripts

This reference gives the Playwright scripts in `tools/docker/` that check the site, and the tools that run them.

## Tools

| Tool | Use |
|---|---|
| `tools/dtest.sh <script.mjs> [args]` | Runs a script from `tools/docker/` on the checkout that holds it. It serves `dist/`, which `pnpm build` makes, inside the container at the loopback address of the container, port 8080 (`ORIGIN`), and the host opens no port. The screenshots go to `/out`, which is `$OUT` on the host, by default `/tmp/dtest`. |
| `tools/dshot.sh` | Screenshots. |
| `tools/dperf.sh` | Frame times. |
| `tools/dsnap.sh` | Screenshots before and after a change. |
| `tools/detsnap.sh` | Fixed screenshots with `detsnap.mjs`. |
| `tools/pdiff.sh` | The pixel difference of two sets of screenshots. |

## Scripts

Each script shows `ok` or `FAIL [item] what`, and it stops with the exit code 1 after a failure.

`tools/dtest.sh <script> [args]` runs one of them.

| Script | Tests |
|---|---|
| `rooms.mjs` | The moves from room to room without a new load of the page: a nav link, Back and a door. Also a check for leaks over many visits. |
| `revisit.mjs [origin] [runs] [names]` | The script changes the room many times, and it measures each room at the first visit and at two more visits. It gives the time from the room change to the first frame, and the maximum frame time in the first second. It also gives the frame time from 3 to 5 seconds, and the number of shader programs that the browser links. The default of `runs` is 3. With `names`, the script also writes the end of the source of each shader that it links after the first visits. This adds time to the first visits. The script writes all the values in `/out/revisit.json`. |
| `heapdiff.mjs [origin] [rounds] [round]` | The memory of the JavaScript objects over rounds of the six rooms. For each type of object, the script gives the change in number and in size from round `round` to the last round. The default of `rounds` is 6, and the default of `round` is 4. |
| `shaders.mjs [query ...]` | The hashes of the shader sources of each material in each room, for each query. The script also writes all the hashes in `/out/shaders.json`. |
| `errs.mjs <url>` | The errors of the console, of the page, of the requests and of HTTP, and the load of the room. |
| `arrival.mjs [origin] [runs] [trace] [rooms] [wait] [angle] [hide] [show]` | The script changes the room many times, and it measures each room at the first visit and at the next visit. It gives the maximum frame time in the first second after the cover goes away, and the frame time from 3 to 5 seconds. It also gives the number of shader programs that the browser links. For the frame with the maximum time, it gives the WebGL calls with their time and their bytes. With `trace`, it also gives the tasks of the browser from a trace of the browser. With `wait`, the script goes back to the lobby before each first visit and waits `wait` seconds there. For this time in the lobby, it gives the frame times, the program links and the bytes that the page reads. With `angle`, the browser uses this ANGLE back end. With `hide`, the script hides the tab for `hide` seconds before each first visit. If the browser cannot hide the tab, the script tells the page that the tab is not visible. With `show`, the script shows the tab for 3 seconds after `show` seconds. It gives the program links and the long frames of these 3 seconds. The default of `runs` is 3. The script writes all the values in `/out/arrival.json`. |
| `measure-selftest.mjs` | [The measure scripts](#the-measure-scripts): a plain page fails at once, the hero page with a pin gives GPU ms, and the deadline stops a script. |

- [The lighting checks](lighting-checks.md) are also scripts in `tools/docker/`.

## The measure scripts

`passes.mjs` and `bench.mjs` use a timer query of the GPU, and a page can have only one timer query at a time.

| Rule | What the scripts do |
|---|---|
| Pin | The query of the page must pin `tier` and `scale` of the governor, for example `/?view=3d&shot=hero&tier=0&scale=1`. |
| Page without a pin | The script stops at once with the exit code 1, and its message names `tier` and `scale`. |
| No sample | The script stops with the exit code 1 when no GPU result comes. |
| Deadline | The clock starts with the script. After 180 seconds and 3 seconds for each second of measure, the script stops the browser and ends with the exit code 3. |
| Deadline of `bench.mjs` | The time is 180 seconds, and 60 seconds and 3 seconds for each second of measure, for each run. |
| Variable | `MEASURE_TIMEOUT_S` sets the deadline in seconds. The `pw` function of `tools/ci/run.sh` sends it to the container. |

- `measure-guard.mjs` holds the pin check and the deadline that both scripts use.
- `tools/test_measure_guard.mjs` tests them without a browser, with `measure-hang.mjs` as a script that does not stop.
- `ci <ref> script measure-selftest.mjs` runs both scripts on a plain page and on the hero page with a pin.
