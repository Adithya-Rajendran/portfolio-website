---
type: reference
title: The files and commands of the proofs
depends: []
---
# The files and commands of the proofs

This reference gives the commands, the files and the results of the proof kit in `tools/formal/`.

## Commands

| Command | Result |
|---|---|
| `Verify.ps1` | Runs the tests of the kit and all proofs on the files of the last commit in the checkout. |
| `Verify.ps1 -KnownFindings` | Runs the same checks. The recorded counterexamples do not make the run fail, but each of them must appear. |
| `Verify.ps1 -Ref <commit>` | Reads the files of a different commit, with its full hash. |
| `Verify.ps1 -WorkingTree` | Reads the files of the checkout, also with changes that are not in a commit. |
| `Verify.ps1 -Quick` | Runs only Z3, without cvc5 and Ethos. |
| `Verify.ps1 -Out <directory>` | Writes the results into this directory. The default is `out/recheck`. |
| `node prove.mjs --help` | Shows the arguments of the program that makes the proofs. |
| `node tools/check-evidence.mjs <directory>` | Checks the hashes and the links of the results against the source files. |

## Exit code

| Code | Meaning |
|---|---|
| 0 | All claims are true. With `-KnownFindings`, the run also found each recorded counterexample. |
| 1 | A claim, a test or a tool failed. |
| 2 | The run is complete, and it found counterexamples. |

## Files

| Path in `tools/formal/` | Contents |
|---|---|
| `proofs/` | The claims, with one module for each part of the site. |
| `lib/` | The functions that read the source code, write the formulas and make the report. |
| `lib/coverage.mjs` | The list of the source files that have a proof for each of their functions. |
| `lib/regressions.mjs` | The mutations. Each row gives an error and the claim that must find it. |
| `test/` | The tests of the kit. |
| `tools/` | The container script, the audit with cvc5 and Ethos, and the checks of the results. |
| `candidate/` | A change to the engine that the site does not have. The kit proves it apart from the site. |
| `prove.mjs` | The program that makes all proofs and writes the results. |

## Results

| File in the directory of the results | Contents |
|---|---|
| `index.html` | The report with all claims, assumptions, counterexamples and mutations. |
| `source.html` | The source code, with a link from each function to its claims. |
| `smt/` | The formulas in the language of the solvers. |
| `derivations.zip` | The proof steps of cvc5. |
| `ethos.json` | The result of Ethos for each proof. |
| `verification.json` | The hashes of all results. |

The directory `tools/formal/out/` is not in Git.

## The container script

The script `tools/container.ps1` makes the container without a network.

| Parameter | Default | Use |
|---|---|---|
| `-Name` | `arcadia-formal` | The name of the container. |
| `-Image` | `blender-win:5.3.1` | The Windows image of the container. |
| `-NodeVolume` | `blender-work` | The Docker volume that holds Node. |
| `-NodeHome` | `C:\work\arcadia-toolchain\node` | The directory of Node in this volume. |
| `-GitFrom` | `blender` | The container from which the script copies Git. |
| `-PythonHome` | The Python that the script finds on the computer | The directory of Python 3.12 for the audit. |
| `-Mount` | None | An additional directory that the container can read and write. |
| `-Recreate` | Off | Removes the container and makes it again. |

## Tools

| Directory in `tools/formal/` | Contents | Source |
|---|---|---|
| `node_modules/` | The packages of `package.json`, with Z3. | `pnpm install --frozen-lockfile --ignore-scripts` |
| `.tools/` | cvc5 1.5.0. | `python -m pip install --target .tools -r tools/requirements.txt` |
| `.tools/ethos/` | Ethos 0.3.0. | The file `ethos.exe` from the release `ethos-0.3.0` of the `cvc5/ethos` repository on GitHub. |
| `.tools/cvc5-src/` | The proof rules of cvc5. | The directory `proofs/eo/cpc` from the tag `cvc5-1.5.0` of the `cvc5/cvc5` repository on GitHub. |

## Parts of the site with a proof

The list `complete` in `lib/coverage.mjs` gives the source files in which each function has a proof or a check with fixed values.

| Part | What the claims show |
|---|---|
| The start of a page | The address selects the correct room, article or mode. The page shows its text, the station or a message. |
| The first files of a page | The page loads each data file one time. An article opens again at the same line. |
| The cover and the page layer | The page shows the cover until the room is complete. A part that does not load gives a page that works or one message. |
| The address and the history | The back and forward controls of the browser go to the correct room and article. |
| The controls | Each button and menu does its one action. The focus of the keyboard goes to a control that a person can use. |
| The agent in the station | An agent can do only the actions on a list. An action that opens a different site starts only after a person permits it. |
| The reader | An article opens in its frame, keeps its position and closes without a change to the room. |
| The engine | The engine loads a room, draws it and removes it. The speed control keeps its limits. |
| The rooms | The robots, lamps and cameras do not go past the limits of their motion. |
| The flight between rooms | The camera starts and ends in the correct poses and shows the correct picture. |
| The textures | Each image of a texture goes to its correct place in memory. The engine removes a texture that no room uses. |
| The view from orbit | Each part of the model has its row in the drawing, and the camera keeps its limits. |
| The generated pages | The links, the pictures, the navigation and the JSON files of the pages agree with the source files. |
| The facts on the pages | The dates, the sequence of the projects and the numbers on the home page agree with the data. Each link goes to a page or a file that the site has. |
