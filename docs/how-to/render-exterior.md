---
type: how-to
title: Render the exterior of the station
depends: [docs/reference/bake-runners.md, docs/how-to/station-drawings.md]
---
# Render the exterior of the station

Use this guide to change the view from orbit and the model at `/station/` together.

## Prerequisites

- The station passes [the checks for the drawings](station-drawings.md).
- The [local machine](../reference/bake-runners.md#local-machine) has Blender and the tools for the images and models.
- The examples use OptiX on an NVIDIA GPU.

## Steps

1. Select the device for the renders of the station.
   ```sh
   export LOBBY_DEVICE=OPTIX
   ```
2. Make the model for the 3D viewer with the shadows at the vertices.
   ```sh
   blender/run.sh -b --python-exit-code 2 -P station/exterior.py -- blender/out/station.glb inspector 512
   ```
3. Keep the names of the parts when you decrease the size of the model.
   ```sh
   ~/.local/opt/gltfpack/gltfpack -i blender/out/station.glb -o public/station/arcadia.glb -cc -kn -ke -km -kv -vp 16 -vn 10 -vc 8 -v
   gzip -9n -c public/station/arcadia.glb > public/station/arcadia.glb.gz
   ```
4. Make both levels of geometry for the home page.
   ```sh
   blender/run.sh -b --python-exit-code 2 -P station/flight.py -- blender/out/flight 512
   ```
5. Copy both models into the site.
   ```sh
   cp blender/out/flight/approach.arc blender/out/flight/orbital.arc public/flight/
   ```
6. Copy the positions of the cameras and the cabins for the markers.
   ```sh
   cp blender/out/flight/frames.json src/flight/frames.json
   ```
7. Render the views of the station.
   ```sh
   blender/run.sh -b --python-exit-code 2 -P station/exterior.py -- blender/out/arrival/portal.png portal,zenith,meridian,daybreak,sight 1280 4608
   ```
8. Render the views of Earth without the station.
   ```sh
   blender/run.sh -b --python-exit-code 2 -P station/exterior.py -- blender/out/arrival/clean-portal.png clean-portal,clean-zenith,plate 1280 3840
   ```
9. Make the AVIF and WebP images in `public/arrival/`.
   ```sh
   node blender/encode.mjs blender/out/arrival portal zenith meridian daybreak sight clean-portal clean-zenith plate
   ```
10. Make the site with the new positions of the markers.
    ```sh
    pnpm build
    ```

## Verification

- At `/`, the markers point to the same cabins on small and large screens.
- With JavaScript off, the home page shows the full station.
- In the 3D viewer at `/station/`, the label of each cabin moves with the cabin.
