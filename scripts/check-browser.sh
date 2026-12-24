#!/usr/bin/env bash
# Checks that need a browser. CI runs this after scripts/check-code.sh. On a new
# machine, run `bunx playwright install chromium` first.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

bun scripts/dev-services.ts
bun run build
# Before the tests, because two packages use this build of the extension at once.
bun run build:test
if ! bun run test:browser; then
  # A test that fails only here is hard to explain without what was on its page.
  find apps packages -name node_modules -prune -o -name error-context.md -exec cat {} +
  exit 1
fi
echo "check-browser: passed"
