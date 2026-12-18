---
type: how-to
title: Serve a new checkout
depends: [docs/reference/room-files.md, docs/explanation/vite-output.md]
---
# Serve a new checkout

Use this guide to make the rooms and the site of a new checkout, and to serve the site.
Git does not keep the packed rooms or `dist/`.

## Prerequisites

- The page tools use Node 24, Python and the version of `pnpm` in `package.json`.
- On Windows, the tools use `python` and `ffmpeg` on `PATH`.
- On Windows, `ARCADIA_OPT` names the directory with `ktx/bin/ktx.exe`, `gltfpack/gltfpack.exe`, `webp/bin/dwebp.exe` and `webp/bin/cwebp.exe`.

## Steps

1. Install the pack tools on Linux.
   ```sh
   tools/get-pack-tools.sh
   ```
2. Make [the room files](../reference/room-files.md) with `python3` (`python` on Windows).
   ```sh
   python3 tools/pack.py
   ```
3. Install the packages.
   ```sh
   pnpm install --frozen-lockfile
   ```
4. Make [the Vite output](../explanation/vite-output.md) and the pages in `dist/`.
   ```sh
   pnpm build
   ```
5. Serve `dist/`.
   ```sh
   python3 tools/serve.py <bind address> <port>
   ```

## Verification

- The browser shows the home page at `/` and the design at `/station/`.
- The address `/?view=3d` opens the Atrium in a browser with WebGL 2.
