---
type: how-to
title: Add a post
depends: [docs/reference/post-file.md, docs/reference/python-tests.md]
---
# Add a post

Use this guide to add a post to the Library.

## Steps

1. Write the post in a new file `data/posts/<slug>.md`, in the format of [the post file](../reference/post-file.md).
2. Copy each image of the post into `data/assets/images/`.
3. Run the content check.
   ```sh
   python3 tools/content.py
   ```
4. Run the page generator.
   ```sh
   pnpm pages --home
   ```

## Verification

- `tools/content.py` shows the new post and no error.
- The file `public/blog/<slug>/index.html` exists.
- The [Python tests](../reference/python-tests.md) pass.

## Next steps

- Make a preview image with the tool in [the post file](../reference/post-file.md#front-matter).
- Copy the JPEG into `data/assets/images/`.
- Set `image` in the post to the file name.
- Give the image alt text in `image_alt`.
- Repeat steps 3 and 4.
