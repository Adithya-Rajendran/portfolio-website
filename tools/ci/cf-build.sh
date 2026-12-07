#!/bin/bash
# Build of dist/ for Cloudflare Workers Builds with the packed rooms of the release rooms-<pack key>
set -euo pipefail
trap 'echo "cf-build: FAILED at line $LINENO: $BASH_COMMAND" >&2' ERR
cd "$(dirname "$0")/../.."
step() { echo "cf-build: $* ($SECONDS s)"; }
key="$(bash tools/ci/pack-key.sh)"
base="${ROOMS_URL_BASE:-https://github.com/Adithya-Rajendran/portfolio-website/releases/download}/rooms-$key"
work="$(mktemp -d)"
PACK_TOOLS="$work/tools"
export PACK_TOOLS
trap 'rm -rf "$work"' EXIT
fetch() {
  local code rc=0
  code="$(curl -fsSL --retry 5 --retry-delay 3 --connect-timeout 20 -o "$work/$1" -w '%{http_code}' "$base/$1")" || rc=$?
  [ "$rc" -ne 0 ] || return 0
  if [ "$code" = 404 ] || [ "$rc" -eq 37 ]; then
    echo "cf-build: rooms-$key is not published yet; the packer publishes it, then retry the build" >&2
    exit 1
  fi
  echo "cf-build: could not download $base/$1 (curl exit $rc, HTTP $code)" >&2
  exit 1
}
step "rooms-$key"
fetch rooms.tar.gz.sha256
if [ "$(awk 'END { print NR }' "$work/rooms.tar.gz.sha256")" != 1 ] || ! grep -Eqx '[0-9a-f]{64}  rooms\.tar\.gz' "$work/rooms.tar.gz.sha256"; then
  echo "cf-build: rooms.tar.gz.sha256 is not one sha256sum line for rooms.tar.gz" >&2
  exit 1
fi
fetch rooms.tar.gz
( cd "$work" && sha256sum -c --quiet rooms.tar.gz.sha256 ) || { echo "cf-build: rooms.tar.gz does not have the SHA-256 in rooms.tar.gz.sha256" >&2; exit 1; }
tar -tzf "$work/rooms.tar.gz" > "$work/list"
if grep -Ev '^public/assets/' "$work/list" | grep -q . || grep -Eq '(^|/)\.\.(/|$)' "$work/list"; then
  echo "cf-build: rooms.tar.gz has a path out of public/assets/" >&2
  exit 1
fi
if tar -tvzf "$work/rooms.tar.gz" | cut -c1 | grep -qv '^[-d]$'; then
  echo "cf-build: rooms.tar.gz has an entry that is not a file or a directory" >&2
  exit 1
fi
rm -rf public/assets
tar -xzf "$work/rooms.tar.gz" --no-same-owner
for src in assets-src/*/; do
  room="$(basename "$src")"
  for f in scene.json room.glb room.head.json; do
    [ -f "public/assets/$room/$f" ] || { echo "cf-build: rooms.tar.gz has no public/assets/$room/$f" >&2; exit 1; }
  done
done
step "tools"
bash tools/get-pack-tools.sh webp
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
