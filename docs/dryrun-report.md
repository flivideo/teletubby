# Dry run on quit / restart / show / select (1 Dec 2026)
Red first (new test, old code): `2 failed (2)`. `system_quit with dryRun`: `expect(host.quit).not.toHaveBeenCalled()` failed.
`system_restart with dryRun`: `AssertionError: expected "spy" to not be called at all, but actually been called 1 times` (args `[null]`).
All four now **honour** dry run (`applied: false` + `preview.would`); none refuses with `dry-run-unsupported`.
- quit, restart: no hook fired. While busy, same `app-busy` refusal as the real call.
- show: window untouched. context.select: context, recorded refusal and change event untouched; a bad target fails as it would for real.
- A non-boolean `dryRun` is now `invalid-input` (before: ignored, so the app acted). Manifest regenerated (new `dryRun` params).
Checks: `dry-run-honest` 9/9; typecheck ok; manifest check ok. No lint script or linter in this repo; Prettier not applied (touched files were already unformatted on main, except `capabilities.ts`).
Full suite: 648 passed, 11 skipped, **1 failed**: `ct0108-tester` compares `src/main/create-console.ts` with an outside template. Neither file is changed here.
Not tested live (the running Teletubby was not touched). Not merged.
Not covered: `set_active_context`, `remember_layout`, `approve_pending` (person-only) still declare no dry run, and their handlers do not check it.
