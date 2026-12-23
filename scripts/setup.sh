#!/usr/bin/env bash
# Prepares a fresh clone. Safe to run more than once.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

hooks=".github/verasic-governance/hooks"
current="$(git config --local core.hooksPath || true)"
if [[ -n "$current" && "$current" != "$hooks" ]]; then
  echo "setup: core.hooksPath is already '$current', left as it is" >&2
  exit 1
fi
git config --local core.hooksPath "$hooks"
echo "setup: git hooks are on ($hooks)"

# Some clones hold only their own branch, and then a diff against origin/main fails.
# Without a network this only prints a note.
limit=()
if command -v timeout >/dev/null; then limit=(timeout 15); fi
if ! GIT_TERMINAL_PROMPT=0 ${limit[@]+"${limit[@]}"} git fetch --quiet --no-tags origin \
  "+refs/heads/main:refs/remotes/origin/main" </dev/null 2>/dev/null; then
  echo "setup: could not fetch main, so origin/main may be missing or old" >&2
fi
