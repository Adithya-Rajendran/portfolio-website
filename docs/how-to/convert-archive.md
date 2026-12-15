---
type: how-to
title: Make the content files from the archive
depends: [docs/reference/sanity-conversion.md]
---
# Make the content files from the archive

Use this guide to make the files from Sanity in a temporary directory.
The site keeps the [changes after the conversion](../reference/sanity-conversion.md#changes-after-the-conversion).

## Steps

1. Run the tests of the conversion in the repository.
   ```sh
   python3 -m unittest tools/test_sanity_to_md.py
   ```
2. Make a temporary directory for the copy.
   ```sh
   trial=$(mktemp -d)
   mkdir "$trial/tools"
   ```
3. Copy the tool into the temporary directory.
   ```sh
   cp tools/sanity_to_md.py "$trial/tools/"
   ```
4. Copy `data/` into the same directory.
   ```sh
   cp -R data "$trial/"
   ```
5. Run the conversion on the copy.
   ```sh
   python3 "$trial/tools/sanity_to_md.py"
   ```
6. Check each file that the tool shows as `DIFFERS`.
7. Run the tool with `--force` on the copy only.
   ```sh
   python3 "$trial/tools/sanity_to_md.py" --force
   ```

## Verification

- The tests of the conversion pass.
- The first run gives exit code 1 if the copy has changes by hand.
- The run with `--force` gives exit code 0.
- `"$trial/data/"` contains the files from the conversion.

## Troubleshooting

If you change a different field by hand, add its name to `edits` in `tools/testdata/sanity-conversion.json`.
Keep the hash of the file from the conversion.
