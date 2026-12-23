#!/usr/bin/env bash
# Checks the product code: format, lint, licenses, types and unit tests. CI runs
# this same script after `bun install --frozen-lockfile`. It needs Docker for
# the database and storage that the API tests use.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

bun run format:check
bun run lint
bun scripts/check-licenses.ts
bun run typecheck
if [ -n "${CI:-}" ]; then
  bun run generate
  git diff --exit-code -- packages/contract || { echo "Run: bun run generate"; exit 1; }
fi
bun scripts/dev-services.ts
bun run test
echo "check-code: passed"
