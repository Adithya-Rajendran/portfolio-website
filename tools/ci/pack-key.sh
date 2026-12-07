#!/bin/bash
# Pack key of HEAD: the first 16 hex digits of the SHA-256 of the tree entries of the inputs of the room pack
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
tree="$(git -C "$root" ls-tree -r --full-tree HEAD -- assets-src tools/pack.py tools/geomcheck.py tools/get-pack-tools.sh tools/ci/pack.Dockerfile tools/ci/pack-rooms.sh)"
[ -n "$tree" ] || { echo "pack-key: HEAD has no pack inputs" >&2; exit 1; }
printf '%s\n' "$tree" | sha256sum | cut -c1-16
