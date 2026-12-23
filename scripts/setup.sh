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
