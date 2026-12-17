# Rules for this repository

This file gives the rules for work in this repository.
Only this file states these rules.
Other files can link to a section of this file.

## Site purpose

Arcadia Station is the main project in this portfolio.
Keep a direct path to the other projects, the posts and the work experience.

Read the code to find how the site works.
Do not use the documentation or the code comments for this check.

## Program work

Read the program plan and your task card before you change a file.
The plan is `/srv/arcadia/work/orch/program-plan.md`.
Sections 5 and 6 of the plan give the rules for branches, pull requests, commits, evidence, file owners and stop conditions.

- Do not merge into `v2-rewrite` or `main`. These branches contain a different site.
- Do not write a network address, a host name, a token or an email address in a file, a commit or a pull request. Write "the CI host".
- Keep the plans, the status, the decisions and the reports out of the repository. Keep them in `/srv/arcadia/work/orch/`.

## Page layer

Read these files before you write code in `src/app/`:

- The Solid guide for agents: `node_modules/solid-js/skills/solid-2.0/SKILL.md` and `node_modules/solid-js/CHEATSHEET.md`.
- The problems that the Solid checks find: `node_modules/solid-js/skills/reactivity-diagnostics/SKILL.md`.
- The UI SDK documents: `node_modules/@ui-sdk/solid/docs/llms.txt`, `core.md` and `rendering.md` in the same directory.
- The page-layer plan: `/srv/arcadia/work/orch/ui-spec.md`.

Use `@ui-sdk/solid` only in `src/app/ui/`, with one file for each component.

## Code comments

1. Start each source file with one header comment on one line.
2. In the header, tell what the file contains. Do not give an explanation, a reason, a decision or a history.
3. Do not write other comments.
4. Put reasons and evidence in the pull request.

The rule applies to these files:

- JavaScript and TypeScript: `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts` and `.tsx`, with the GLSL in their strings.
- Python: `.py`, with docstrings.
- Shell: `.sh` and `.bash`. PowerShell: `.ps1`.
- CSS: `.css`. HTML: `.html` and `.htm`, with their scripts and styles.
- Dockerfiles.

These items are not comments for the rule:

- A shebang on line 1, and `<!doctype html>` before the header.
- Text in a string that is not GLSL, and text in HTML attributes.
- The marks that the page generator replaces: `<!--site:head-->` and `<!--site:page-->`.
- These tool directives, with only rule names after them:
  `eslint-disable`, `eslint-disable-line`, `eslint-disable-next-line`, `eslint-enable`,
  `@ts-expect-error`, `@ts-nocheck`, `@ts-check`, `@vite-ignore`, `@__PURE__`, `#__PURE__`,
  `/// <reference ... />`, `prettier-ignore`, `stylelint-disable`, `stylelint-enable`,
  `# noqa`, `# type:` with a type or `ignore`, `# pragma: no cover`, `# -*- coding: ... -*-`, `# fmt: off`, `# fmt: on`, `# fmt: skip`,
  `# shellcheck disable=`, `#Requires` with `-Version`, `-Modules`, `-RunAsAdministrator` or `-PSEdition`, and the Dockerfile directives `# syntax=`, `# escape=` and `# check=`.

The rule does not apply to these files:

- The files in `public/vendor/`.
- The files that a tool makes: the files in `public/asset-catalogue/`, and `public/lighting-review/index.html`.
- Empty files.

## Documentation

Write the product documentation in Markdown.
The rules apply to each Markdown file in the repository, with these exceptions:

- `AGENTS.md` and `CLAUDE.md`: only the language rules apply.
- The posts and the projects in `data/posts/` and `data/projects/`.
- The test data in `tools/testdata/`, and the files in `public/vendor/`.

### Code and documentation

1. Read the code to find how the system works. Do not use the documentation for this. When the code and the documentation do not agree, the code is correct.
2. When your change makes a documentation page incorrect, correct the page in the same pull request.

### Types and directories

The documentation follows Diátaxis, at <https://diataxis.fr/>.

1. Give each documentation page one type: tutorial, how-to guide, reference, explanation or index.
2. Put each page in the directory of its type: `docs/tutorial/`, `docs/how-to/`, `docs/reference/` or `docs/explanation/`. Do not make directories below these directories.
3. Use the name `index.md` for the index of a directory. Use `docs/index.md` for the index of all the documentation. `README.md` is an index that links to `docs/index.md`. `glossary.md` is a reference.
4. Start each page with a front matter block. Use only the keys `type`, `title` and `depends`. The value of `type` is `tutorial`, `how-to`, `reference`, `explanation` or `index`, and agrees with the directory.
5. Use one first-level heading, at the start. Make it the same as the title.
6. Do not write comments in a page. A link definition with no target, or that no link uses, is a comment.

This block is an example of front matter:

```markdown
---
type: how-to
title: Remove a file from the legacy list
depends: [AGENTS.md, docs/reference/doc-checks.md]
---
```

### Contents of each type

Each type has one purpose. Do not put the content of two types in one page. Write a section or a page only when it has content.

1. In a tutorial, teach a new person through a task that the person does. Write numbered steps. At the end, the person has a result that works. Tell the person what the result is, for example in a last section "Result".
2. In a how-to guide, give the steps of one task to a person who uses the project. Write a numbered list of steps. If the guide has other sections, put the steps in the section "Steps". You can use these sections, in this sequence: "Prerequisites", "Steps", "Verification", "Troubleshooting", "Next steps" and "Additional resources".
3. In the "Steps" section, write only a numbered list of steps. You can put a code block under a step. Do not write numbered lists in the other sections.
4. In the steps of a tutorial or a how-to guide, write one action in each step, in one sentence. Do not put "and", "or", "then" or a comma between two actions.
5. In a reference, give the facts. Use tables or lists when they make the facts clear. Use only one sentence in a paragraph. Do not write steps or instructions.
6. In an explanation, tell how a thing works and the reasons for it. Do not write steps or instructions. Put lists of facts in a reference.
7. In an index, write the title, one sentence that tells the purpose, and lists of links to pages. You can put second-level headings between the lists. Do not add other text. The index of a directory links only to the pages in its directory.

### Dependency graph

1. Write each fact in one page only. In other pages, link to that page.
2. In `depends`, write the path of each Markdown file that the page links to, and no other path. Use paths from the root of the repository.
3. Do not make a cycle in the `depends` graph.
4. Make each page available through links from [the documentation index](docs/index.md).
5. Make sure that each link goes to a file and a heading that exist.
6. Do not write the same sentence or paragraph in two pages. The check also finds sentences and paragraphs that are almost the same.

### Language

Write in ASD-STE100 Simplified Technical English (STE), with the project glossary.
These rules are a subset of STE that a tool or a review can check.

1. Use only approved words. In a word with a hyphen, use an approved word for each part. The approved words are the general words in `.vale/styles/config/dictionaries/ste.dic` and the terms in [the glossary](glossary.md).
2. Use each word with its one meaning.
3. Before you use a new technical name or technical verb, add it to the glossary with one meaning.
4. Write a maximum of 20 words in a sentence of a tutorial or a how-to guide. Write a maximum of 25 words in a sentence of other text.
5. Write a maximum of six sentences in a paragraph.
6. Write one instruction in each sentence.
7. Use the active voice.
8. Use the imperative in the steps of a tutorial or a how-to guide.
9. Do not use idioms or slang.
10. Use a maximum of three nouns in a noun cluster.
11. Use only the simple tenses: the past, the present and the future.
12. Write about one topic in each paragraph.

### Checks

The `static` tier runs the checks.
This table shows the rules that a tool checks and the rules that a review checks.

| Rule | Check |
|---|---|
| Code comments 1 and 3, the file types, the directives and the exceptions | `tools/comments/check.py` |
| Code comments 2 | Review. `tools/comments/check.py` finds some words of explanation and history. |
| Types and directories 1 to 6 | `tools/docs/check.py` |
| Contents of each type 1 to 7 | `tools/docs/check.py` finds the problems in the list under this table. Review finds the other problems. |
| Code and documentation 1 and 2 | Review |
| Dependency graph 2 to 6 | `tools/docs/check.py` |
| Dependency graph 1 | Review. `tools/docs/check.py` finds the duplicates that rule 6 tells about. |
| Language 1, 4, 5 and 9 | Vale, with the rules in `.vale/`. `tools/docs/check.py` checks the parts of words with a hyphen. |
| Language 7 | Vale finds some forms of the passive. Review finds the other forms. |
| Language 6 and 8, in the steps of a tutorial or a how-to guide | `tools/docs/check.py` |
| Language 2, 3, 10, 11 and 12 | Review |

For the contents of each type, `tools/docs/check.py` finds only these problems:

- A tutorial or a how-to guide with no numbered list.
- A numbered list or a heading for steps in a reference or an explanation.
- In a how-to guide with a "Steps" section, a numbered list out of that section, or other text in that section.
- In a reference or an explanation, a sentence that starts with an approved verb, and then a word such as "the", "a", "to" or code.
- An index with text that is not a list of links, or the index of a directory with a link out of the directory.

Review finds the other problems. Examples are a page with the content of two types, instructions in other forms, and lists of facts in an explanation.

### Legacy list

The file `tools/ci/legacy.txt` lists the files that do not obey these rules yet.
The checks do not examine a file on the list while its hash agrees with the hash on the list.

1. Do not add a line to the list, and do not change a line.
2. When you change a file on the list, make the file obey the rules, and remove its line.
3. When a file on the list obeys the rules, remove its line. If you do not remove the line, the check fails.
