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
   python3 tools/site.py
   ```

## Verification

- `tools/content.py` shows the new post and no error.
- The file `public/blog/<slug>/index.html` exists.
- The [Python tests](../reference/python-tests.md) pass.
