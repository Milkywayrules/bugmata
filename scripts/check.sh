#!/usr/bin/env bash
# Repository checks that need no installed packages. CI runs this same script.
#   scripts/check.sh                 check files
#   scripts/check.sh --commits BASE  also check commit messages in BASE..HEAD
#   PR_TITLE="..."                   also check a pull request title
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

commit_hook=".github/verasic-governance/hooks/commit-msg"
no_reply='^(noreply@(anthropic|github)\.com|[^@[:space:]]+@users\.noreply\.github\.com)$'
failed=0
fail() {
  echo "FAIL: $1" >&2
  failed=1
}

check_shell() {
  local file
  while IFS= read -r -d '' file; do
    bash -n "$file" || fail "$file has a shell syntax error"
  done < <(git ls-files -z --cached --others --exclude-standard -- '*.sh' '.github/verasic-governance/hooks/*')
}

check_files() {
  python3 - <<'PY' || failed=1
import json, os, re, subprocess, sys
from urllib.parse import unquote

files = [f for f in subprocess.run(
    ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    check=True, capture_output=True, text=True).stdout.split("\0") if f and os.path.isfile(f)]
errors = []


def without_code_blocks(path):
    text = open(path, encoding="utf-8").read()
    return re.sub(r"^(```|~~~).*?^\1", "", text, flags=re.S | re.M)


def anchors(path):
    found = set()
    for heading in re.findall(r"^#{1,6}\s+(.+?)\s*$", without_code_blocks(path), flags=re.M):
        slug = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", heading).lower()
        slug = re.sub(r"[^\w\- ]", "", slug).replace(" ", "-")
        candidate, n = slug, 0
        while candidate in found:
            n += 1
            candidate = f"{slug}-{n}"
        found.add(candidate)
    return found


for path in files:
    if path.endswith(".json"):
        try:
            json.load(open(path, encoding="utf-8"))
        except ValueError as error:
            errors.append(f"{path} is not valid JSON: {error}")
    if path.endswith(".md"):
        text = re.sub(r"`[^`\n]*`", "", without_code_blocks(path))
        for link in re.findall(r"\]\(<?([^)>\s]+)>?(?:\s+\"[^\"]*\")?\)", text):
            if re.match(r"[a-z][a-z0-9+.-]*:", link, flags=re.I):
                continue
            target, _, anchor = unquote(link).partition("#")
            base = "." if target.startswith("/") else os.path.dirname(path)
            full = os.path.normpath(os.path.join(base, target.lstrip("/"))) if target else path
            if not os.path.exists(full):
                errors.append(f"{path} links to {link}, which does not exist")
            elif anchor and full.endswith(".md") and anchor not in anchors(full):
                errors.append(f"{path} links to {link}, but that heading does not exist")

skills = ".claude/skills"
for name in sorted(os.listdir(skills)) if os.path.isdir(skills) else []:
    folder = os.path.join(skills, name)
    if not os.path.isdir(folder):
        continue
    path = os.path.join(folder, "SKILL.md")
    if not name.startswith("usetarsee-"):
        errors.append(f"{folder} must start with usetarsee-")
    if not os.path.isfile(path):
        errors.append(f"{folder} has no SKILL.md")
        continue
    front = re.match(r"---\n(.*?)\n---\n", open(path, encoding="utf-8").read(), flags=re.S)
    fields = dict(re.findall(r"^([\w-]+):[ \t]*(.*)$", front.group(1), flags=re.M)) if front else {}
    if fields.get("name", "").strip("\"' ") != name:
        errors.append(f"{path} needs a name that matches its folder")
    if not fields.get("description", "").strip():
        errors.append(f"{path} needs a description")

for error in errors:
    print(f"FAIL: {error}", file=sys.stderr)
sys.exit(bool(errors))
PY
}

# Runs the commit hook on a copy. The hook removes attribution lines instead of
# rejecting them, so a changed copy also counts as a failure.
check_message() {
  local label="$1" message="$2" tmp
  tmp="$(mktemp)"
  printf '%s\n' "$message" >"$tmp"
  if ! bash "$commit_hook" "$tmp"; then
    fail "$label breaks the commit convention"
  elif [[ "$(cat "$tmp")" != "$message" ]]; then
    fail "$label has an attribution line"
  fi
  rm -f "$tmp"
}

check_commits() {
  local base="$1" commits commit
  if ! commits="$(git rev-list --no-merges "$base..HEAD")"; then
    fail "cannot list the commits after $base"
    return
  fi
  for commit in $commits; do
    check_message "commit ${commit:0:9}" "$(git log -1 --format=%B "$commit")"
  done
}

check_crew() {
  if ! command -v node >/dev/null; then
    fail "node is needed to check the crew files"
    return
  fi
  node scripts/build-crew.mjs --check || failed=1
  node --test scripts/build-crew.test.mjs >/dev/null || fail "the tests of scripts/build-crew.mjs fail. Run: node --test scripts/build-crew.test.mjs"
}

# Every file belongs to an area of the map, so that a change reaches all of them.
check_areas() {
  local skill=".claude/skills/usetarsee-align/scripts"
  python3 "$skill/areas.py" check || failed=1
  python3 "$skill/areas_test.py" >/dev/null 2>&1 || fail "the tests of areas.py fail. Run: python3 $skill/areas_test.py"
}

# Commits are public, so an author or committer may only use a no-reply address.
# The address itself is not printed, because the logs of CI are public too.
check_people() {
  local range="$1" list commit author committer
  if ! list="$(git log --format='%H%n%ae%n%ce' "$range")"; then
    fail "cannot read the commits in $range"
    return
  fi
  while IFS= read -r commit && IFS= read -r author && IFS= read -r committer; do
    if ! [[ "$author" =~ $no_reply && "$committer" =~ $no_reply ]]; then
      fail "commit ${commit:0:9} shows a personal email address. How to fix it: docs/lessons/2026-12-23-check-commit-authors.md"
    fi
  done <<<"$list"
}

base=""
if [[ "${1:-}" == "--commits" ]]; then
  base="${2:?--commits needs a base, such as origin/main}"
elif [[ $# -gt 0 ]]; then
  echo "check: unknown argument: $1" >&2
  exit 2
fi

check_shell
check_files
check_areas
check_crew
[[ -z "$base" ]] || check_commits "$base"
check_people "${base:+$base..}HEAD"
[[ -z "${PR_TITLE:-}" ]] || check_message "the pull request title" "$PR_TITLE"

if [[ "$failed" -ne 0 ]]; then
  echo "check: failed" >&2
  exit 1
fi
echo "check: passed"
