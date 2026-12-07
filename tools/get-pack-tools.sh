#!/bin/bash
# Download of the pinned command-line tools for tools/pack.py and the page generator into PACK_TOOLS or ~/.local/opt
set -euo pipefail
O="${PACK_TOOLS:-$HOME/.local/opt}"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
cd "$T"
[ $# -gt 0 ] || set -- ktx gltfpack webp
get() {
  curl -fsSL --retry 5 --retry-delay 3 -o "$2" "$1"
  echo "$3  $2" | sha256sum -c --quiet - || { echo "get-pack-tools: $2 does not have the pinned SHA-256" >&2; exit 1; }
}
for tool in "$@"; do
  case "$tool" in
    ktx)
      get https://github.com/KhronosGroup/KTX-Software/releases/download/v4.4.2/KTX-Software-4.4.2-Linux-x86_64.tar.bz2 ktx.tar.bz2 a8781bad05f9624edbf910b7f258cd0a4ba7d3e63b49ecc0a0ab440bf6a0a245
      mkdir -p "$O/ktx"
      tar -xjf ktx.tar.bz2 -C "$O/ktx" --strip-components=1
      "$O/ktx/bin/ktx" --version | grep -qx 'ktx version: v4.4.2'
      ;;
    gltfpack)
      get https://github.com/zeux/meshoptimizer/releases/download/v1.3/gltfpack-ubuntu.zip gltfpack.zip 0666d9dc40d60fe5b9a45f3fc24f8e6ca87112974bd5de9ca57152aa13d06017
      mkdir -p "$O/gltfpack"
      unzip -o -q gltfpack.zip -d "$O/gltfpack"
      chmod +x "$O/gltfpack/gltfpack"
      "$O/gltfpack/gltfpack" -v 2>&1 | grep -q '^gltfpack 1.3$'
      ;;
    webp)
      get https://storage.googleapis.com/downloads.webmproject.org/releases/webp/libwebp-1.5.0-linux-x86-64.tar.gz webp.tar.gz f4bf49f85991f50e86a5404d16f15b72a053bb66768ed5cc0f6d042277cc2bb8
      mkdir -p "$O/webp"
      tar -xzf webp.tar.gz -C "$O/webp" --strip-components=1
      "$O/webp/bin/dwebp" -version | grep -qx '1.5.0'
      "$O/webp/bin/cwebp" -version | grep -qx '1.5.0'
      ;;
    *)
      echo "get-pack-tools: unknown tool '$tool'; the tools are ktx, gltfpack and webp" >&2
      exit 2
      ;;
  esac
  echo "ok: $O/$tool"
done
