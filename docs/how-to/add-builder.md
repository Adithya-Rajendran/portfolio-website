---
type: how-to
title: Add a shared builder
depends: [docs/explanation/room-kit.md, docs/reference/model-tools.md, docs/how-to/asset-census.md]
---
# Add a shared builder

Use this guide to add a builder to [the shared kit of the rooms](../explanation/room-kit.md).

## Prerequisites

- You have the list of the rooms that use the builder.

## Steps

1. Write the builder as a function in the form that [the shared kit](../explanation/room-kit.md#how-a-builder-works) gives.
2. Add the builder to the dict of its module, for example `TECH` in `blender/assets_tech.py`.
3. Render the builder alone in its canonical studio with [the model tools](../reference/model-tools.md).
   ```sh
   python3 tools/review-models.py <key>
   ```

## Verification

- `blender/out/model-review/<room>/` has two views of the builder.

## Troubleshooting

- Keep `FX_screen0` on the catalogue at the end of the Library table. Check drone clearance above the table after a change to the dock or the delivery position.

## Next steps

- [Count the parts of the rooms](asset-census.md) again.
