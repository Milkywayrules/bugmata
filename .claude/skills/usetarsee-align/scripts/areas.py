#!/usr/bin/env python3
"""Lists the areas of a map, so that nobody forgets one.

  areas.py check [--root DIR] [--map FILE]           fail if a tracked file has no area
  areas.py find WORDS... [--root DIR] [--map FILE]   show where words stand, for each area.
                                                     Areas that are history only show a count,
                                                     unless you add --history

Without --map, it uses map.md in the folder DIR, or else the map of this skill.
"""
import argparse
import fnmatch
import os
import re
import subprocess
import sys

SKILL_MAP = ".claude/skills/usetarsee-align/references/map.md"


def read_areas(path):
    """Returns [(area, [patterns])] from the first table with a Files column."""
    areas, columns = [], None
    for line in open(path, encoding="utf-8"):
        if not line.startswith("|"):
            if areas:
                break
            columns = None
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if columns is None:
            columns = cells
        elif "Files" in columns and not set(line) <= set("|-: \n"):
            patterns = re.findall(r"`([^`]+)`", cells[columns.index("Files")])
            areas.append((cells[0], patterns))
    return areas


def history_areas(path):
    """Returns the areas whose row says "History", because old text stays there."""
    rows = (line for line in open(path, encoding="utf-8") if line.startswith("|") and "History" in line)
    return {row.strip().strip("|").split("|")[0].strip() for row in rows}


def matches(file, pattern):
    return file.startswith(pattern) if pattern.endswith("/") else fnmatch.fnmatchcase(file, pattern)


def area_of(file, areas):
    return next((name for name, patterns in areas if any(matches(file, p) for p in patterns)), None)


def tracked(root):
    command = ["git", "-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"]
    out = subprocess.run(command, check=True, capture_output=True, text=True).stdout
    return sorted({f for f in out.split("\0") if f and os.path.isfile(os.path.join(root, f))})


def check(areas, files):
    problems = [f"{file} has no area" for file in files if area_of(file, areas) is None]
    for name, patterns in areas:
        for pattern in patterns:
            if not any(matches(file, pattern) for file in files):
                problems.append(f'"{name}" lists {pattern}, which matches no file')
    return problems


def find(areas, files, root, words):
    # Spaces, line breaks and the marks of Markdown and comments count as the same, so "four ideas"
    # also finds "four-ideas" and "**four** ideas". A number never matches inside a longer number.
    gap = r"[\s_*`>/#|~-]+"
    parts = [gap.join(re.escape(p) for p in re.split(r"[\s_-]+", word.strip()) if p) for word in words]
    parts = [(r"(?<!\d)" if part[0].isdigit() else "") + part + (r"(?!\d)" if part[-1].isdigit() else "") for part in parts if part]
    wanted = re.compile("|".join(parts), re.IGNORECASE)
    hits = {name: [] for name, _ in areas}
    for file in files:
        name = area_of(file, areas) or "No area"
        if wanted.search(file):
            hits.setdefault(name, []).append(f"{file} (the file name)")
        if not os.path.realpath(os.path.join(root, file)).startswith(os.path.realpath(root) + os.sep):
            continue  # a link that leaves the repository
        try:
            text = open(os.path.join(root, file), encoding="utf-8").read()
        except UnicodeDecodeError:
            continue
        for match in wanted.finditer(text):
            start = text.rfind("\n", 0, match.start()) + 1
            end = text.find("\n", match.end())
            line = " ".join(text[start : end if end >= 0 else None].split())
            at = max(0, line.lower().find(match.group().split()[0].lower()) - 60)
            hits.setdefault(name, []).append(f"{file}:{text.count(chr(10), 0, match.start()) + 1}: {line[at : at + 160]}")
    return hits


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["check", "find"])
    parser.add_argument("words", nargs="*")
    parser.add_argument("--root", default=".")
    parser.add_argument("--map")
    parser.add_argument("--history", action="store_true")
    options = parser.parse_args()
    if options.command == "find" and not any(re.sub(r"[\s_-]+", "", word) for word in options.words):
        parser.error("find needs at least one word")

    candidates = [options.map] if options.map else [os.path.join(options.root, p) for p in ("map.md", SKILL_MAP)]
    path = next((p for p in candidates if os.path.isfile(p)), None)
    if path is None:
        sys.exit(f"no map found: {', '.join(candidates)}")
    areas = read_areas(path)
    if not areas:
        sys.exit(f"{path} has no table with a Files column")
    files = tracked(options.root)

    if options.command == "check":
        problems = check(areas, files)
        for problem in problems:
            print(f"FAIL: {problem}. Correct {path}", file=sys.stderr)
        sys.exit(1 if problems else 0)
    history = set() if options.history else history_areas(path)
    for name, lines in find(areas, files, options.root, options.words).items():
        hidden = lines and name in history
        print(f"\n{name}: {len(lines) or 'nothing found'}{' (history, not shown)' if hidden else ''}")
        if hidden:
            continue
        for line in lines:
            print(f"  {line}")


if __name__ == "__main__":
    main()
