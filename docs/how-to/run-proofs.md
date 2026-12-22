---
type: how-to
title: Run the proofs
depends: [docs/reference/proof-files.md]
---
# Run the proofs

Use this guide to run the proofs of the site code in a Docker container on Windows.

## Prerequisites

- The checkout is a full Git clone, because the proofs read the files of one commit.
- Docker has the image, the volume and the container that [the parameters of the container script](../reference/proof-files.md#the-container-script) name.
- `tools/formal/` has the packages and the audit tools of [the table of tools](../reference/proof-files.md#tools).

## Steps

1. Open PowerShell in `tools/formal/`.
2. Start the container.
   ```powershell
   .\tools\container.ps1
   ```
3. Run all proofs with both solvers.
   ```powershell
   docker exec arcadia-formal powershell -NoProfile -File Verify.ps1 -KnownFindings
   ```
4. Check the files of the results.
   ```powershell
   docker exec arcadia-formal node tools/check-evidence.mjs out/recheck
   ```

## Verification

- The exit code of step 3 is 0.
- The output of step 3 has the line `Evidence links, reference ledgers and digests verified.`
- `out/recheck/index.html` shows each claim with its source lines.

## Troubleshooting

- The script stops when the container of this name is for a different directory. Then give a new name with `-Name`, and use it in the next steps.
- For a fast run while you change a claim, add `-Quick`. It does not use cvc5 or Ethos.
- To run the proofs on files that are not in a commit, add `-WorkingTree`.
- When a claim fails after a change to the site, read its counterexample in the output. Then correct the code or the claim.
- A run can stop because the source of a function with a proof changed. The message gives the name of the function. Read the function again and correct its claims.
