#!/bin/sh
# The opt-in suite (AUD-02): tests that need files from one Mac, outside this repo — the AppyTron template, the
# segment-writer skill, the voice profile. Not part of `npm test`, the pre-push hook or CI. A missing file FAILS.
# Override a location with APPYTRON_TEMPLATE_CREATE_CONSOLE, SEGMENT_WRITER_SKILL_DIR or VOICE_PROFILE.
cd "$(dirname "$0")/.." || exit 1
exec npx vitest run -c vitest.this-mac.config.ts --maxWorkers 4 --minWorkers 1 "$@"
