#!/usr/bin/env bash
# Checks that need a browser. CI runs this after scripts/check-code.sh. On a new
# machine, run `bunx playwright install chromium` first.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

bun scripts/dev-services.ts
bun run build
bun run test:browser
echo "check-browser: passed"
