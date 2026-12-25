---
type: explanation
title: The proofs of the code
depends: [docs/reference/proof-files.md]
---
# The proofs of the code

A test runs a function with some values and compares the results.
A proof shows that a claim about a function is true for all values that its assumptions permit.
The proof kit in `tools/formal/` makes such proofs for the parts of the site that are the most important to a visitor.
The kit only reads the code of the site, and the site does not use the kit.

## How the kit makes a proof

The kit reads the TypeScript or JavaScript source of a function and writes the effect of each statement as a formula.
The claim is also a formula, for example "each link of the page goes to a page that the site has".
Then the solver Z3 looks for values that agree with the code and make the claim false.
When there are no such values, the claim is true.
When there are such values, they are a counterexample, and the report shows them.

Some code has too many different effects for a formula, for example the layout of a page.
For this code, the kit runs the functions with fixed values and compares the results with a second calculation.
The report gives the type of each check, so a person can see the difference between a proof and an example.

## The reason for more than one program

A solver is a large program, and it can have an error.
For this reason, the kit gives each formula to a second solver, cvc5, which must agree with Z3.
For each claim that is true, cvc5 also writes the full proof, step by step.
The small program Ethos reads these steps and accepts only steps that follow from the formula.

## How the kit tests its claims

A claim can be true and not find an error in the code.
To find such claims, the kit makes one error in a copy of the code in memory and runs the proofs again.
This error is a mutation, for example a different limit or a condition that is not there.
One or more claims must then be false, or the run fails.

## What a proof does not show

A proof tells about the source code and not about the browser that runs it.
Each claim gives its assumptions, for example how the browser calls a function or which values a package returns.
When an assumption is incorrect, the claim can be incorrect too.
The proofs do not check the GPU, the network, the files of the rooms or the speed of the site.
The browser tests check these parts.

A change to a function also changes its formula, so a claim can fail after a change that is correct.
Then the person who makes the change reads the claim and changes the code or the claim.

[The files and commands of the proofs](../reference/proof-files.md) gives the commands, the results and the parts of the site with a proof.
