# Unit tests for tools/docs/check.py, with the Vale cases when VALE names a Vale binary.
import importlib.util
import os
import shutil
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
SPEC = importlib.util.spec_from_file_location("docs_check", os.path.join(HERE, "check.py"))
dc = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(dc)
VALE = os.environ.get("VALE")
BT = chr(96)
FENCE = BT * 3

GLOSSARY = """---
type: reference
title: Glossary
depends: []
---
# Glossary

This table gives the approved technical names and technical verbs.

| Term | Kind | Forms | Meaning |
|---|---|---|---|
| bake | verb | bakes, baked | To calculate the light of a room and keep it in textures. |
| explanation | name | explanations | A page that tells how a thing works. |
| room | name | rooms | One of the six areas of the station. |
| station | name | - | The site as one place with six rooms. |
"""

STATION = "docs/explanation/station.md"

EXPLANATION = """---
type: explanation
title: The station
depends: []
---
# The station

The station has six rooms. Each room has a name and a path.
"""


def fm(kind, title, depends=""):
    return "---\ntype: %s\ntitle: %s\ndepends: [%s]\n---\n# %s\n\n" % (kind, title, depends, title)


def index_for(paths):
    paths = ["glossary.md"] + sorted(paths)
    body = "".join("- [%s](%s)\n" % (os.path.basename(p)[:-3], os.path.relpath(p, "docs").replace(os.sep, "/")) for p in paths)
    return fm("index", "Index", ", ".join(paths)) + "This index gives the pages.\n\n" + body


class Tree:
    def __init__(self, files, vale_style=False):
        self.root = tempfile.mkdtemp(prefix="docs-check-test-")
        self.files = dict(files)
        if vale_style:
            shutil.copytree(os.path.join(REPO, ".vale"), os.path.join(self.root, ".vale"))
        else:
            os.makedirs(os.path.join(self.root, ".vale"))
            shutil.copy(os.path.join(REPO, ".vale", "verbs.txt"), os.path.join(self.root, ".vale", "verbs.txt"))
        for path, text in self.files.items():
            full = os.path.join(self.root, path)
            os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, "w", encoding="utf-8") as f:
                f.write(text)

    def run(self, vale=None, legacy=None, base=None):
        return dc.check(self.root, sorted(self.files), vale=vale, legacy=legacy, base=base)

    def close(self):
        shutil.rmtree(self.root, ignore_errors=True)


def base_files(**extra):
    files = {"glossary.md": GLOSSARY, STATION: EXPLANATION}
    files.update(extra)
    if "docs/index.md" not in files:
        files["docs/index.md"] = index_for([p for p in files if p.startswith("docs/") and p.endswith(".md")])
    return files


def with_index(files, index):
    files = dict(files)
    files["docs/index.md"] = index
    return files


HOW_TO = fm("how-to", "Bake a room") + "## Prerequisites\n\n- The room has a model.\n\n## Steps\n\n1. Bake the room.\n2. Check the textures.\n\n## Verification\n\n- The room has textures.\n"
TUTORIAL = fm("tutorial", "Bake your first room") + "In this tutorial, you bake one room.\n\n## Bake\n\n1. Open the room.\n2. Bake the room.\n\nThe room has new textures.\n\n## Result\n\nThe room has the light of the station.\n"


class DocsCheckTest(unittest.TestCase):
    def check(self, files, **kw):
        t = Tree(files, vale_style=kw.pop("vale_style", False))
        try:
            return t.run(**kw)
        finally:
            t.close()

    def problems(self, files, path, **kw):
        results, _ = self.check(files, **kw)
        return results[path]

    def assertProblem(self, files, path, text, **kw):
        got = self.problems(files, path, **kw)
        self.assertTrue(any(text in p for p in got), "%r not in %r" % (text, got))

    def assertClean(self, files, path):
        self.assertEqual(self.problems(files, path), [])

    def test_valid_tree_has_no_problems(self):
        results, _ = self.check(base_files(**{"docs/how-to/bake.md": HOW_TO, "docs/tutorial/first.md": TUTORIAL}))
        self.assertEqual({p: v for p, v in results.items() if v}, {})

    def test_missing_front_matter(self):
        self.assertProblem(base_files(**{STATION: "# The station\n\nThe station has six rooms.\n"}), STATION, "front matter")

    def test_unknown_key_and_type(self):
        files = base_files(**{STATION: EXPLANATION.replace("type: explanation", "type: concept\nowner: me")})
        got = self.problems(files, STATION)
        self.assertTrue(any("unknown front matter key" in p for p in got))
        self.assertTrue(any("type must be one of" in p for p in got))

    def test_type_must_agree_with_the_directory(self):
        files = base_files(**{"docs/reference/station.md": EXPLANATION})
        self.assertProblem(files, "docs/reference/station.md", "does not agree with the place of the file")
        files = base_files(**{"docs/explanation/index.md": EXPLANATION})
        self.assertProblem(files, "docs/explanation/index.md", "is an index")
        self.assertProblem(base_files(**{"README.md": EXPLANATION}), "README.md", "README.md is an index")
        self.assertProblem(base_files(**{"glossary.md": GLOSSARY.replace("type: reference", "type: explanation")}), "glossary.md", "glossary.md is a reference")

    def test_page_outside_the_type_directories_fails(self):
        for path in ["docs/station.md", "docs/explanation/rooms/station.md", "tools/notes.md", "docs/concepts/station.md"]:
            self.assertProblem(base_files(**{path: EXPLANATION}), path, "a documentation page is in docs/tutorial/")

    def test_title_must_match_heading(self):
        files = base_files(**{STATION: EXPLANATION.replace("# The station", "# A station")})
        self.assertProblem(files, STATION, "is not the title")

    def test_index_rules(self):
        files = base_files()
        index = files["docs/index.md"]
        self.assertProblem(with_index(files, index + "\nThe station is good.\n"), "docs/index.md", "one paragraph of one sentence")
        self.assertProblem(with_index(files, index + "\n### More\n"), "docs/index.md", "contains only its title")
        self.assertProblem(with_index(files, index + "\n" + FENCE + "\nx\n" + FENCE + "\n"), "docs/index.md", "contains only its title")
        self.assertProblem(with_index(files, index.replace("(explanation/station.md)", "(explanation/station.md) and more")), "docs/index.md", "one link to a documentation page")
        grouped = index.replace("- [glossary]", "## Words\n\n- [glossary]").replace("- [station]", "## Places\n\n- [station]")
        self.assertClean(with_index(files, grouped), "docs/index.md")
        self.assertClean(with_index(files, index.replace("This index gives the pages.\n\n", "")), "docs/index.md")
        self.assertProblem(with_index(files, index.replace("This index gives the pages.", "This index gives the pages. It is long.")), "docs/index.md", "one paragraph of one sentence")

    def test_directory_index_links_only_to_its_directory(self):
        good = fm("index", "Explanation", STATION) + "This index gives the explanations.\n\n- [The station](station.md)\n"
        files = base_files(**{"docs/explanation/index.md": good})
        files["docs/index.md"] = index_for(["docs/explanation/index.md"])
        self.assertClean(files, "docs/explanation/index.md")
        self.assertEqual(self.problems(files, STATION), [])
        bad = fm("index", "Explanation", STATION + ", docs/how-to/bake.md") + "This index gives the explanations.\n\n- [The station](station.md)\n- [Bake](../how-to/bake.md)\n"
        files = base_files(**{"docs/explanation/index.md": bad, "docs/how-to/bake.md": HOW_TO})
        self.assertProblem(files, "docs/explanation/index.md", "links only to pages in docs/explanation/")

    def test_how_to_rules(self):
        path = "docs/how-to/bake.md"

        def files(text):
            return base_files(**{path: text})

        self.assertClean(files(HOW_TO), path)
        optional = HOW_TO.replace("## Verification\n\n- The room has textures.\n", "").replace("## Prerequisites\n\n- The room has a model.\n\n", "")
        self.assertClean(files(optional), path)
        more = HOW_TO + "\n## Troubleshooting\n\n- Bake the room again.\n\n## Next steps\n\n- Pack the room.\n\n## Additional resources\n\n- The glossary.\n"
        self.assertClean(files(more), path)
        self.assertClean(files(HOW_TO.replace("## Steps", "## Procedure")), path)
        self.assertClean(files(HOW_TO.replace("## Verification", "## Notes")), path)
        bare = fm("how-to", "Bake a room") + "1. Bake the room.\n2. Check the textures.\n"
        self.assertClean(files(bare), path)
        self.assertProblem(files(fm("how-to", "Bake a room") + "The room has textures.\n"), path, "a how-to guide has numbered steps")
        self.assertProblem(files(HOW_TO.replace("1. Bake the room.\n", "1. Bake the room.\n\nThe bake is slow.\n\n")), path, "contains only numbered steps")
        self.assertProblem(files(HOW_TO.replace("- The room has textures.", "1. Open the room.")), path, "outside its Steps section has no steps")
        code = HOW_TO.replace("1. Bake the room.\n", "1. Bake the room.\n\n   " + FENCE + "sh\n   python3 tools/pack.py\n   " + FENCE + "\n\n")
        self.assertClean(files(code), path)
        loose = HOW_TO.replace("1. Bake the room.\n", "1. Bake the room.\n\n" + FENCE + "sh\npython3 tools/pack.py\n" + FENCE + "\n\n")
        self.assertProblem(files(loose), path, "indented under a step")
        for joined in ["Open the file and run the check.", "Open the file, run the check.", "Open the file or run the check.", "Bake the room and then check the textures."]:
            self.assertProblem(files(HOW_TO.replace("2. Check the textures.", "2. " + joined)), path, "one action")
        self.assertClean(files(HOW_TO.replace("# Bake a room\n\n", "# Bake a room\n\nThis guide bakes one room.\n\n")), path)
        self.assertClean(files(HOW_TO.replace("2. Check the textures.", "2. Compare the old and new textures.")), path)
        self.assertProblem(files(HOW_TO.replace("2. Check the textures.", "2. The textures are good.")), path, "approved verb")
        self.assertProblem(files(HOW_TO.replace("2. Check the textures.", "2. Check the textures. Bake the room.")), path, "one sentence")

    def test_tutorial_rules(self):
        path = "docs/tutorial/first.md"

        def files(text):
            return base_files(**{path: text})

        self.assertClean(files(TUTORIAL), path)
        no_steps = TUTORIAL.replace("1. Open the room.\n2. Bake the room.\n", "- Open the room.\n- Bake the room.\n")
        self.assertProblem(files(no_steps), path, "a tutorial has numbered steps")
        self.assertClean(files(TUTORIAL.replace("## Result\n\nThe room has the light of the station.\n", "")), path)
        self.assertProblem(files(TUTORIAL.replace("2. Bake the room.", "2. The room bakes.")), path, "approved verb")
        self.assertProblem(files(TUTORIAL.replace("2. Bake the room.", "2. Bake the room and check the textures.")), path, "one action")

    def test_explanation_has_no_steps_or_instructions(self):
        for extra in ["1. Bake the room.", "> 1. Bake the room.", "## Steps\n\nThe room has a path.", "Step 1: bake the room."]:
            self.assertProblem(base_files(**{STATION: EXPLANATION + "\n" + extra + "\n"}), STATION, "an explanation has no steps")
        for extra in ["Run the bake before you pack the room.", "- Open the room first.", "The bake is slow. Run it at night.", "To make the textures, run the bake.", "Remove `dist/` before a build."]:
            self.assertProblem(base_files(**{STATION: EXPLANATION + "\n" + extra + "\n"}), STATION, "gives no instructions")
        for fact in ["The bake runs before the pack, because the pack reads the textures.", "Change is slow on the host, so the bake runs at night.", "- Run time: ten minutes."]:
            self.assertClean(base_files(**{STATION: EXPLANATION + "\n" + fact + "\n"}), STATION)

    def test_reference_rules(self):
        path = "docs/reference/rooms.md"
        ref = fm("reference", "Rooms") + "The rooms are on this list. Each room has a path.\n"
        got = self.problems(base_files(**{path: ref}), path)
        self.assertFalse(any("tables or lists" in p for p in got))
        self.assertTrue(any("one sentence" in p for p in got))
        good = fm("reference", "Rooms") + "This reference gives the rooms.\n\n| Room | Path |\n|---|---|\n| Atrium | / |\n\n- The bake runs before the pack.\n"
        self.assertClean(base_files(**{path: good}), path)
        self.assertProblem(base_files(**{path: good + "\n1. Bake the room.\n"}), path, "a reference has no steps")
        self.assertProblem(base_files(**{path: good + "\n- Run the bake before the pack.\n"}), path, "gives no instructions (found 'Run')")
        self.assertProblem(base_files(**{path: good + "\nUse the table to find a room.\n"}), path, "gives no instructions (found 'Use')")
        for fact in ["- Run time: ten minutes.", "- Start time is midnight.", "- Change log: none.", "- Open ports are 8080 and 8081.", "- Use count: 3."]:
            self.assertClean(base_files(**{path: good + "\n" + fact + "\n"}), path)

    def test_depends_must_equal_links(self):
        self.assertProblem(base_files(**{STATION: EXPLANATION.replace("depends: []", "depends: [glossary.md]")}), STATION, "has no link to it")
        self.assertProblem(base_files(**{STATION: EXPLANATION + "\nThe [glossary](../../glossary.md) has the words.\n"}), STATION, "depends does not list it")

    def test_cycle_fails(self):
        a = fm("explanation", "Alpha", "docs/explanation/b.md") + "Alpha uses [beta](b.md).\n"
        b = fm("explanation", "Beta", "docs/explanation/a.md") + "Beta uses [alpha](a.md).\n"
        results, _ = self.check(base_files(**{"docs/explanation/a.md": a, "docs/explanation/b.md": b}))
        self.assertTrue(any("cycle" in p for p in results["docs/explanation/a.md"] + results["docs/explanation/b.md"]))

    def test_orphan_fails(self):
        files = base_files()
        files["docs/explanation/other.md"] = fm("explanation", "Other") + "The other room has a path.\n"
        self.assertProblem(files, "docs/explanation/other.md", "no link path")

    def test_readme_is_the_entry_index(self):
        readme = fm("index", "Arcadia Station", "docs/index.md") + "This index gives the start of the documentation.\n\n- [Index](docs/index.md)\n"
        results, _ = self.check(base_files(**{"README.md": readme}))
        self.assertEqual({p: v for p, v in results.items() if v}, {})
        alone = fm("index", "Arcadia Station", "glossary.md") + "This index gives the start of the documentation.\n\n- [Glossary](glossary.md)\n"
        self.assertProblem(base_files(**{"README.md": alone}), "README.md", "links to the docs index")

    def test_missing_index_fails(self):
        files = base_files()
        del files["docs/index.md"]
        self.assertProblem(files, STATION, "not available")

    def test_broken_links_fail(self):
        self.assertProblem(base_files(**{STATION: EXPLANATION.replace("depends: []", "depends: [docs/explanation/none.md]") + "\nThe [none](none.md) page has more.\n"}), STATION, "does not exist")
        self.assertProblem(base_files(**{STATION: EXPLANATION.replace("depends: []", "depends: [glossary.md]") + "\nThe [glossary](../../glossary.md#nothing) has the words.\n"}), STATION, "heading that does not exist")
        self.assertClean(base_files(**{STATION: EXPLANATION.replace("depends: []", "depends: [glossary.md]") + "\nThe [glossary](../../glossary.md#glossary) has the words.\n"}), STATION)
        self.assertProblem(base_files(**{STATION: EXPLANATION + "\nThe [glossary](/glossary.md) has the words.\n"}), STATION, "use a relative link")

    def test_reference_style_and_html_links_count(self):
        a_path, b_path = "docs/explanation/a.md", "docs/explanation/b.md"
        ref = fm("explanation", "Alpha", b_path) + "Alpha uses [beta][b].\n\n[b]: b.md\n"
        b = fm("explanation", "Beta") + "Beta has a path.\n"
        results, _ = self.check(base_files(**{a_path: ref, b_path: b}))
        self.assertEqual(results[a_path], [])
        self.assertEqual(results[b_path], [])
        html = fm("explanation", "Alpha", b_path) + 'Alpha uses <a href="b.md">beta</a>.\n'
        results, _ = self.check(base_files(**{a_path: html, b_path: b}))
        self.assertEqual(results[a_path], [])
        hidden = fm("explanation", "Alpha") + "Alpha uses [beta][b].\n\n[b]: none.md\n"
        self.assertProblem(base_files(**{a_path: hidden}), a_path, "does not exist")
        cyc = fm("explanation", "Beta", a_path) + "Beta uses [alpha][a].\n\n[a]: a.md\n"
        results, _ = self.check(base_files(**{a_path: html, b_path: cyc}))
        self.assertTrue(any("cycle" in p for p in results[a_path] + results[b_path]))

    def test_repeated_heading_anchors(self):
        target = fm("explanation", "Beta") + "## Use\n\nBeta has a path.\n\n## Use\n\nBeta has a name.\n"
        a = fm("explanation", "Alpha", "docs/explanation/b.md") + "Alpha has [the second use](b.md#use-1).\n"
        results, _ = self.check(base_files(**{"docs/explanation/a.md": a, "docs/explanation/b.md": target}))
        self.assertEqual(results["docs/explanation/a.md"], [])

    def test_headings_in_code_of_unchecked_files_are_not_anchors(self):
        other = "# Old\n\n" + FENCE + "\n# not a heading\n" + FENCE + "\n"
        files = base_files(**{"data/posts/old.md": other, STATION: EXPLANATION.replace("depends: []", "depends: [data/posts/old.md]") + "\nThe [old](../../data/posts/old.md#not-a-heading) post has more.\n"})
        self.assertProblem(files, STATION, "heading that does not exist")

    def test_duplicates_of_legacy_files_fail_on_the_new_page(self):
        para = "The engine draws each room with the light that the bake keeps in its textures, and the governor keeps the frame time in its limit."
        old = "# Old notes\n\n" + para + "\n"
        t = Tree(base_files(**{"docs/old.md": old, STATION: EXPLANATION + "\n" + para + "\n"}))
        try:
            _, digests = t.run()
            results, _ = t.run(legacy={"docs/old.md": digests["docs/old.md"]})
            self.assertTrue(any("docs/old.md" in p for p in results[STATION]), results[STATION])
            self.assertFalse(any("same" in p for p in results["docs/old.md"]))
        finally:
            t.close()

    def test_hidden_comments_in_link_definitions_fail(self):
        for hidden in ["[//]: # (hidden)", "[note]: <> (hidden)", "[note]: #"]:
            self.assertProblem(base_files(**{STATION: EXPLANATION + "\n" + hidden + "\n"}), STATION, "hidden comment")
        with_dep = EXPLANATION.replace("depends: []", "depends: [glossary.md]")
        self.assertProblem(base_files(**{STATION: with_dep + "\n[g]: ../../glossary.md\n"}), STATION, "no link uses the link definition [g]")
        self.assertClean(base_files(**{STATION: with_dep + "\nThe [glossary][g] has the words.\n\n[g]: ../../glossary.md\n"}), STATION)
        self.assertClean(base_files(**{STATION: with_dep + "\nThe [g] has the words.\n\n[g]: ../../glossary.md\n"}), STATION)

    def test_setext_headings_are_headings(self):
        self.assertClean(base_files(**{STATION: EXPLANATION.replace("# The station\n", "The station\n===========\n")}), STATION)
        files = base_files(**{STATION: EXPLANATION + "\nUse\n---\n\nThe room has a path.\n",
                              "docs/explanation/b.md": fm("explanation", "Beta", STATION) + "Beta has [a use](station.md#use).\n"})
        results, _ = self.check(files)
        self.assertEqual(results["docs/explanation/b.md"], [])
        self.assertProblem(base_files(**{STATION: EXPLANATION + "\nMore\n====\n"}), STATION, "exactly one first-level heading")

    def test_hyphenated_words_need_approved_parts(self):
        for text, want in [("\nThe station has a six-room path.\n", []), ("\nThe station has a room-xyzzy path.\n", ["'xyzzy' of 'room-xyzzy'"])]:
            t = Tree(base_files(**{STATION: EXPLANATION + text}), vale_style=True)
            try:
                results, _ = dc.check(t.root, sorted(t.files), language=True)
            finally:
                t.close()
            if want:
                self.assertTrue(any(want[0] in p for p in results[STATION]), results)
            else:
                self.assertEqual(results[STATION], [])

    def test_exclusions_are_the_agents_list(self):
        with open(os.path.join(REPO, "AGENTS.md"), encoding="utf-8") as f:
            agents = f.read()
        for p in dc.EXCLUDED + dc.RULE_FILES + tuple(dc.FOLDERS) + tuple(dc.FIXED):
            self.assertIn(BT + p + BT, agents)
        for t in dc.TYPES:
            self.assertIn(BT + t + BT, agents)
        for s in ["Prerequisites", "Steps", "Verification", "Troubleshooting", "Next steps", "Additional resources", "Result"]:
            self.assertIn('"%s"' % s, agents)
        self.assertTrue(dc.in_scope("node_modules/x.md"))

    def test_comment_in_page_fails(self):
        self.assertProblem(base_files(**{STATION: EXPLANATION + "\n<!-- more -->\n"}), STATION, "comments")

    def test_duplicate_sentence_fails(self):
        sentence = "The station keeps the light of each room in its textures."
        files = base_files(**{STATION: EXPLANATION + "\n" + sentence + "\n", "docs/explanation/light.md": fm("explanation", "Light") + sentence + "\n"})
        results, _ = self.check(files)
        self.assertTrue(any("same sentence" in p for p in results[STATION] + results["docs/explanation/light.md"]))

    def test_near_duplicate_paragraph_fails(self):
        para_a = "The engine draws each room with the light that the bake keeps in its textures, and the governor keeps the frame time in its limit."
        para_b = "The engine draws each room with the light that the bake keeps in the textures, and the governor keeps the frame time in the limit."
        files = base_files(**{STATION: EXPLANATION + "\n" + para_a + "\n", "docs/explanation/light.md": fm("explanation", "Light") + para_b + "\n"})
        results, _ = self.check(files)
        self.assertTrue(any("almost the same" in p for p in results["docs/explanation/light.md"] + results[STATION]))

    def test_index_links_may_repeat_the_same_label(self):
        label = "The station and the six rooms of the site"
        files = base_files()
        files["docs/index.md"] = files["docs/index.md"].replace("- [station]", "- [%s]" % label)
        files["README.md"] = fm("index", "Arcadia Station", "docs/index.md, " + STATION) + "This index gives the start of the documentation.\n\n- [Index](docs/index.md)\n- [%s](%s)\n" % (label, STATION)
        results, _ = self.check(files)
        self.assertEqual({p: v for p, v in results.items() if v}, {})

    def test_glossary_rules(self):
        self.assertProblem(base_files(**{"glossary.md": GLOSSARY.replace("| bake | verb |", "| zone | verb |")}), "glossary.md", "alphabetical")
        self.assertProblem(base_files(**{"glossary.md": GLOSSARY.replace("| room | name |", "| room | thing |")}), "glossary.md", "the kind of")
        accented = GLOSSARY.replace("| room | name |", "| résumé | name | - | The PDF of the work history. |\n| room | name |")
        self.assertClean(base_files(**{"glossary.md": accented}), "glossary.md")
        self.assertProblem(base_files(**{"glossary.md": GLOSSARY + "| station | name | - | The site. |\n"}), "glossary.md", "two times")

    def test_rule_files_have_no_page_rules(self):
        self.assertClean(base_files(**{"AGENTS.md": "# Rules\n\nRead [the glossary](glossary.md).\n"}), "AGENTS.md")
        self.assertProblem(base_files(**{"AGENTS.md": "# Rules\n\nRead [the index](docs/none.md).\n"}), "AGENTS.md", "does not exist")

    def test_out_of_scope_files_are_not_checked(self):
        results, _ = self.check(base_files(**{"data/posts/a.md": "no front matter\n", "tools/testdata/b.md": "x\n"}))
        self.assertNotIn("data/posts/a.md", results)
        self.assertNotIn("tools/testdata/b.md", results)

    def test_legacy_list(self):
        old = "# Old\n\nNo front matter.\n"
        t = Tree(base_files(**{"docs/old.md": old}))
        try:
            results, digests = t.run()
            legacy = {"docs/old.md": digests["docs/old.md"]}
            results, digests = t.run(legacy=legacy)
            self.assertEqual(dc.legacy_list.apply(results, digests, legacy, None, "legacy.txt"), [])
            stale = {"docs/old.md": "0" * 16}
            self.assertTrue(any("front matter" in e for e in dc.legacy_list.apply(results, digests, stale, None, "legacy.txt")))
            grown = dc.legacy_list.apply(results, digests, legacy, [("int.txt", {})], "legacy.txt")
            self.assertTrue(any("must not grow" in e for e in grown))
            strict = [("int.txt", dict(legacy)), ("ws-opt.txt", {})]
            self.assertTrue(any("ws-opt.txt" in e and "must not grow" in e for e in dc.legacy_list.apply(results, digests, legacy, strict, "legacy.txt")))
            changed = [("int.txt", {"docs/old.md": "1" * 16})]
            self.assertTrue(any("may only be removed" in e for e in dc.legacy_list.apply(results, digests, legacy, changed, "legacy.txt")))
            self.assertEqual(dc.legacy_list.apply(results, digests, legacy, [("int.txt", dict(legacy)), ("ws-ui.txt", dict(legacy))], "legacy.txt"), [])
            clean = {STATION: digests[STATION]}
            results, digests = t.run(legacy=clean)
            self.assertTrue(any("obeys the rules now" in e for e in dc.legacy_list.apply(results, digests, dict(clean, **legacy), None, "legacy.txt")))
        finally:
            t.close()

    def test_vocab_entries(self):
        self.assertEqual(dc.vocab_entries([("bake", "verb", ["bakes"]), ("KTX2", "name", []), ("how-to guide", "name", [])]),
                         sorted(["[Bb]ake", "[Bb]akes", "KTX2", "[Hh]ow\\-to", "[Gg]uide"]))


@unittest.skipUnless(VALE and os.path.exists(VALE), "VALE does not name a Vale binary")
class ValeTest(unittest.TestCase):
    def problems(self, text, name=STATION):
        t = Tree(base_files(**{name: text}), vale_style=True)
        try:
            results, _ = t.run(vale=VALE)
            return results[name]
        finally:
            t.close()

    def test_clean_text_passes(self):
        self.assertEqual(self.problems(EXPLANATION), [])

    def test_glossary_words_pass(self):
        self.assertEqual(self.problems(EXPLANATION + "\nThe station bakes the light of each room.\n"), [])

    def test_long_sentence_fails(self):
        long = " ".join(["The station has six rooms"] + ["and the room has a path"] * 5) + ".\n"
        got = self.problems(EXPLANATION + "\n" + long)
        self.assertTrue(any("more than 25 words" in p for p in got), got)

    def test_accented_glossary_word_passes(self):
        glossary = GLOSSARY.replace("| room | name |", "| résumé | name | - | The PDF of the work history. |\n| room | name |")
        t = Tree(base_files(**{"glossary.md": glossary, STATION: EXPLANATION + "\nThe station has a résumé.\n"}), vale_style=True)
        try:
            results, _ = t.run(vale=VALE)
        finally:
            t.close()
        self.assertEqual(results[STATION], [])
        self.assertFalse([p for p in results["glossary.md"] if "sumé" in p or "alphabetical" in p])

    def test_non_glossary_word_fails(self):
        got = self.problems(EXPLANATION + "\nThe station has a spaceport.\n")
        self.assertTrue(any("'spaceport' is not an approved word" in p for p in got), got)

    def test_passive_fails(self):
        for text in ["The room is baked.", "The room was then baked.", "The room gets baked."]:
            got = self.problems(EXPLANATION + "\n" + text + "\n")
            self.assertTrue(any("passive" in p for p in got), (text, got))

    def test_banned_phrase_fails(self):
        got = self.problems(EXPLANATION + "\nThe station has six rooms as well as a path.\n")
        self.assertTrue(any("as well as" in p for p in got), got)

    def test_long_paragraph_fails(self):
        got = self.problems(EXPLANATION + "\n" + "The room has a path. " * 7 + "\n")
        self.assertTrue(any("six sentences" in p for p in got), got)

    def test_step_sentence_limit_is_20_in_how_to_guides_and_tutorials(self):
        step = "Bake the room with the light of the station and keep the light in the textures of the room for the station."
        got = self.problems(HOW_TO.replace("1. Bake the room.", "1. " + step), "docs/how-to/bake.md")
        self.assertTrue(any("more than 20 words" in p for p in got), got)
        got = self.problems(TUTORIAL.replace("2. Bake the room.", "2. " + step), "docs/tutorial/first.md")
        self.assertTrue(any("more than 20 words" in p for p in got), got)
        got = self.problems(EXPLANATION + "\nThe bake keeps the light of the station in the textures of the room for the station and the visitor.\n")
        self.assertFalse(any("more than 20 words" in p for p in got), got)


if __name__ == "__main__":
    unittest.main()
