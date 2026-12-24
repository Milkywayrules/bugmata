import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "areas.py")
MAP = """# Map

| Not | This |
| --- | --- |
| `x` | y |

| Area | Files | Always read for |
| --- | --- | --- |
| Entry | `README.md` `map.md` | all |
| Docs | `docs/` | all |
| Old | `old/` | nothing. History |
"""


class AreasTest(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        subprocess.run(["git", "init", "-q", self.folder.name], check=True)
        self.write("map.md", MAP)
        self.write("README.md", "Four ideas\n")
        self.write("old/b.md", "four ideas\n")
        self.write("docs/a.md", "one\nwe make four\nideas a week\n")

    def write(self, name, text):
        path = os.path.join(self.folder.name, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as file:
            file.write(text)

    def run_script(self, *args):
        command = [sys.executable, SCRIPT, *args, "--root", self.folder.name]
        return subprocess.run(command, capture_output=True, text=True)

    def test_every_file_has_an_area(self):
        self.assertEqual(self.run_script("check").returncode, 0)

    def test_a_new_folder_needs_an_area(self):
        self.write("new/file.txt", "x")
        result = self.run_script("check")
        self.assertEqual(result.returncode, 1)
        self.assertIn("new/file.txt has no area", result.stderr)

    def test_a_removed_folder_leaves_the_map(self):
        os.remove(os.path.join(self.folder.name, "docs/a.md"))
        self.assertIn("lists docs/, which matches no file", self.run_script("check").stderr)

    def test_find_ignores_case_and_line_breaks(self):
        out = self.run_script("find", "four ideas").stdout
        self.assertIn("README.md:1:", out)
        self.assertIn("docs/a.md:2:", out)

    def test_find_sees_through_marks_and_comments(self):
        self.write("docs/b.md", "**four** ideas\n")
        self.write("docs/c.ts", "// we make four\n// ideas\n")
        out = self.run_script("find", "four ideas").stdout
        self.assertIn("docs/b.md:1:", out)
        self.assertIn("docs/c.ts:1:", out)

    def test_find_keeps_numbers_whole(self):
        self.write("docs/d.md", "24 a week\n")
        self.write("docs/e.md", "4 a week\n")
        out = self.run_script("find", "4 a week").stdout
        self.assertNotIn("docs/d.md", out)
        self.assertIn("docs/e.md:1:", out)
        self.write("docs/f.md", "release 10\n")
        self.assertIn("Docs: nothing found", self.run_script("find", "release 1").stdout)

    def test_find_does_not_follow_links_out(self):
        with tempfile.NamedTemporaryFile("w", suffix=".txt") as outside:
            outside.write("four ideas")
            outside.flush()
            os.symlink(outside.name, os.path.join(self.folder.name, "docs/link.md"))
            self.assertNotIn("docs/link.md", self.run_script("find", "four ideas").stdout)

    def test_find_names_areas_without_a_hit(self):
        self.assertIn("Docs: nothing found", self.run_script("find", "nowhere at all").stdout)

    def test_find_only_counts_history(self):
        self.assertIn("Old: 1 (history, not shown)", self.run_script("find", "four ideas").stdout)
        self.assertIn("old/b.md:1:", self.run_script("find", "four ideas", "--history").stdout)

    def test_find_needs_a_word(self):
        self.assertNotEqual(self.run_script("find", " - ").returncode, 0)


if __name__ == "__main__":
    unittest.main()
