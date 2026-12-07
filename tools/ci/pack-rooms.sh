#!/bin/bash
# Pack of the rooms of HEAD in the pack image into <outdir>: rooms.tar.gz, rooms.tar.gz.sha256 and pack-key
set -euo pipefail
trap 'echo "pack-rooms: FAILED at line $LINENO: $BASH_COMMAND" >&2' ERR
[ $# -eq 1 ] || { echo "usage: tools/ci/pack-rooms.sh <outdir>" >&2; exit 2; }
root="$(cd "$(dirname "$0")/../.." && pwd)"
mkdir -p "$1"
out="$(cd "$1" && pwd)"
key="$(bash "$root/tools/ci/pack-key.sh")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
step() { echo "pack-rooms: $* ($SECONDS s)"; }
step "rooms-$key"
mkdir "$work/src" "$work/image"
git -C "$root" archive HEAD assets-src tools | tar -x -C "$work/src"
cp "$work/src/tools/get-pack-tools.sh" "$work/image/"
image="arcadia-pack:$key"
step "image $image"
docker build -t "$image" -f "$work/src/tools/ci/pack.Dockerfile" "$work/image"
step "pack on $(nproc) processors"
docker run --rm --user "$(id -u):$(id -g)" -v "$work/src":/src -w /src "$image" \
  bash -c 'set -euo pipefail; ls assets-src | xargs -P "$(nproc)" -I{} python3 tools/pack.py {}'
rooms=()
for d in "$work/src/assets-src"/*/; do
  room="$(basename "$d")"
  for f in scene.json room.glb room.head.json; do
    [ -f "$work/src/public/assets/$room/$f" ] || { echo "pack-rooms: public/assets/$room/$f is missing" >&2; exit 1; }
  done
  rooms+=("public/assets/$room")
done
step "archive"
mkdir "$work/out"
docker run --rm --user "$(id -u):$(id -g)" -v "$work/src":/src:ro -v "$work/out":/out -w /src "$image" \
  bash -c 'set -euo pipefail; tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode=u=rwX,go=rX --format=gnu -cf - "$@" | gzip -n -9 > /out/rooms.tar.gz' _ "${rooms[@]}"
mv "$work/out/rooms.tar.gz" "$out/rooms.tar.gz"
( cd "$out" && sha256sum rooms.tar.gz > rooms.tar.gz.sha256 )
echo "$key" > "$out/pack-key"
step "done: rooms.tar.gz $(stat -c %s "$out/rooms.tar.gz") bytes, $(cut -c1-16 "$out/rooms.tar.gz.sha256")"
