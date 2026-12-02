#!/usr/bin/env bash
set -euo pipefail

# Sync Phantasy OpenBot with upstream CopilotKit/openbot while preserving
# our isolated VTuber presence layer (app/src/presence, app/src/skins/phantasy).

echo "Fetching upstream (CopilotKit/openbot)..."
git fetch upstream

CURRENT_BRANCH=$(git rev-parse --abbrev-ref HEAD)
echo "Rebasing ${CURRENT_BRANCH} onto upstream/main..."
git rebase upstream/main

echo "Done! Run 'bun test app/tests/skins.test.ts app/tests/presence.test.ts' to verify."
