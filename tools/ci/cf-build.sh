#!/bin/bash
# Build of dist/ for Cloudflare Workers Builds: the pinned pack tools, the packed rooms, the packages and the pages
set -euo pipefail
trap 'echo "cf-build: FAILED at line $LINENO: $BASH_COMMAND" >&2' ERR
cd "$(dirname "$0")/../.."
PACK_TOOLS="$(mktemp -d)"
export PACK_TOOLS
trap 'rm -rf "$PACK_TOOLS"' EXIT
step() { echo "cf-build: $* ($SECONDS s)"; }
step "tools"
bash tools/get-pack-tools.sh
step "pack"
rm -rf public/assets
python3 tools/pack.py
step "install"
pnpm install --frozen-lockfile
step "build"
rm -rf dist
pnpm build
for src in assets-src/*/; do
  room="$(basename "$src")"
  [ -f "dist/assets/$room/scene.json" ] || { echo "cf-build: dist/assets/$room/scene.json is missing" >&2; exit 1; }
done
step "done"
