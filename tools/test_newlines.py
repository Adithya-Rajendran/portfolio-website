# Unit tests of the newline check in tools/ci/newlines.py.
import contextlib
import importlib.util
import io
import os
import subprocess
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SPEC = importlib.util.spec_from_file_location("newlines", os.path.join(HERE, "ci", "newlines.py"))
newlines = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(newlines)


class Problem(unittest.TestCase):
    def test_one_newline_is_correct(self):
        self.assertIsNone(newlines.problem(b"text\n"))
        self.assertIsNone(newlines.problem(b"text\r\n"))
        self.assertIsNone(newlines.problem(b"\n"))

    def test_no_newline(self):
        self.assertEqual(newlines.problem(b"text"), "no newline at the end")
        self.assertEqual(newlines.problem(b"text\n "), "no newline at the end")

    def test_two_newlines(self):
        self.assertEqual(newlines.problem(b"text\n\n"), "more than one newline at the end")
        self.assertEqual(newlines.problem(b"text\r\n\r\n"), "more than one newline at the end")
        self.assertEqual(newlines.problem(b"\n\n"), "more than one newline at the end")

    def test_empty_and_binary_files_are_not_text(self):
        self.assertIsNone(newlines.problem(b""))
        self.assertIsNone(newlines.problem(b"\x89PNG\x00\x01"))


class Repository(unittest.TestCase):
    def test_only_tracked_files(self):
        with tempfile.TemporaryDirectory() as root:
            subprocess.run(["git", "init", "-q", root], check=True)
            files = {"good.txt": b"a\n", "none.md": b"a", "two.py": b"a\n\n", "empty": b"", "bin.dat": b"a\x00", "untracked.txt": b"a"}
            for name, data in files.items():
                with open(os.path.join(root, name), "wb") as f:
                    f.write(data)
            subprocess.run(["git", "-C", root, "add", "good.txt", "none.md", "two.py", "empty", "bin.dat"], check=True)
            names = newlines.tracked(root)
            self.assertNotIn("untracked.txt", names)
            self.assertEqual(newlines.check(root, names), ["none.md: no newline at the end", "two.py: more than one newline at the end"])
            with contextlib.redirect_stdout(io.StringIO()) as said:
                self.assertEqual(newlines.main([root]), 1)
            self.assertIn("newlines: 5 files, 2 problems", said.getvalue())

    def test_the_repository_obeys(self):
        root = os.path.dirname(HERE)
        if newlines.git_files(root) is None and not os.environ.get("CI_JOB"):
            self.skipTest("not a git checkout")
        self.assertEqual(newlines.check(root, newlines.tracked(root)), [])


if __name__ == "__main__":
    unittest.main()
