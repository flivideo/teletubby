---
generated: 2026-09-23
generator: system-context
audience: agent
status: snapshot
commit: 243e255
---

# Teletubby — Agent Notes

Only what the code cannot tell you, and nothing CLAUDE.md already says. It already covers
launching, the capability core, the open contract, the styling rules and the gotchas.

## Tooling

- Launch with `npm run app` (overmind, detached). Never `npm run dev` from an agent.
- Isolated runs: `APPYTRON_HOME=<tmp> npm run app`. `create-console.ts` (the template's seam, CT-0043) moves
  `userData` (so `teletubby.json` and `control.json`) and `pictures` under `<tmp>`. Projects are still read from the
  real `~`, and script verbs write the open project's `fli.tubby.json`, so use `dryRun: true` there.
- Drive the app with `bin/teletubby.mjs call <verb> --input '<json>' --as agent:<name>`. Read
  verb shapes from `teletubby capabilities` (generated), not from any doc.
- **Every call is recorded** (`observer.called`, first in `core.invoke`). A door that answers a verb without reaching
  `invoke` calls `core.observe` (served) or `core.refused`. The window calls as `human:ui`; launch as
  `app:teletubby-launch`. Mark ids only in `LOG_SAFE_IDS`; history is kept forever. `docs/events-report.md`.
- **Two names per verb, both live** (ADR-005): snake on `/api/invoke` and the CLI (`write_script`),
  `family.verb` on JSON-RPC `/api/rpc`, the spec and the console (`script.write`). The map is
  `DOTTED_NAME` in `src/core/agent-layer.ts`. A new verb needs an entry there, or the import fails. Both doors
  answer both names (the snake one is the manifest's `x-aliases`).
- **The seam parses input and owns dry run.** A handler gets parsed input; `context.sent` is the raw one (approvals are
  bound to it). `dryRun` on a verb with `supportsDryRun: false` is refused `dry-run-unsupported`, reads included.
  `docs/door-standard-report.md`.
- **Pre-push hook** `.githooks/pre-push` runs `api:check`; `npm install` turns it on for that checkout
  (`prepare`: `fli-skill hooks`).
- After changing a verb, a field or a refusal code, run `npm run api:openrpc` and commit
  `api/openrpc.json`. `npm run api:check` (and `npm test`) fail on a stale spec.
- Schema drift check: `python3 /Users/davidcruwys/dev/ad/appydave-plugins/dev-team/skills/schema-mirror/scripts/verify_mirror.py docs/schema-mirror.json`.
  Regenerate with `extract_typescript.py` + `render_mirror.py` after any change to
  `src/shared/*` or `src/core/input-shapes.ts`.
- **To bring the window in front: `scripts/app.sh show`** (it calls `system_show`). The app raises
  itself (create, restore, show, `moveTop`, focus) and replies with `visible`/`focused` read from the
  window. Exit 0 only when visible. Never start the app. Don't use `open -a Electron.app` or System
  Events: they need Accessibility and can start a second Electron. Needs a restart to go live.
- The mirror covers the domain zod schemas but **not the per-verb input schemas**. `INPUT` in
  `src/core/input-shapes.ts` is listed under "Declared but not read". Get verb inputs from
  `teletubby capabilities`, which is generated from `INPUT`.

- **Press log (always on).** Every position change while presenting (`step` ↓, `back` ↑, `jump` = any other move,
  plus `start` / `stop` per script) is appended as one JSON line by `src/core/press-log.ts`. Renderer hook:
  `src/renderer/src/press-log.ts` → IPC `press-log:append` → main stamps `t` (ISO ms) + `mono`. Files:
  `<project>/teletubby/press-logs/<scriptId>-<ISO>.jsonl` (the open context's project dir, beside `fli.tubby.json`),
  or `<userData>/press-logs/` with no context. One file per `start`…`stop`; append-only; a write failure is logged
  to the console, never shown. `scripts/voice-follow-replay.mjs <transcript> <script> --press-log <file> [--take-start <ISO>]`
  compares the aligner with those presses (offset = aligner − press; negative = aligner early). Without `--take-start`
  the log's first `start` is taken as the recording's t=0 — only right if you hit record then. Fixture:
  `test/fixtures/press-log/`.

## Pitfalls

- **Main-process changes need a real restart.** HMR only reaches the renderer. The window-state
  and dock-icon code in `src/main/` takes effect on the next launch, and the rule is that an
  agent does not restart a running Teletubby.
- **`onReady` is also the macOS `activate` handler** (`create-console.ts`). Anything added to
  `onReady` in `src/main/index.ts` must sit **after** the `if (core)` early return, or a dock
  click runs it a second time.
- **`write_script` needs an open context.** No context → `invalid_input`. `project` in the input
  must equal the open one; it never selects a project.
- **A script written with no triggers walks its paragraphs** (`activeBeats` in `store.ts`; E01,
  5 Dec 2026). `step` indexes beats: the authored triggers, else one per paragraph. The trigger
  column stays empty and says so — never derive trigger words from paragraphs; rule 3 forbids
  positional maps. Position code uses `activeBeats`; only the trigger column uses `activeTriggers`.
- **A variant reaches a script only through `write_script` with `variant`.** `write_transcript` refuses `kind: 'variant'`.
- **`stage_select` takes `variantId`, which needs `scriptId`.** Already on stage answers `applied: false, alreadyOnStage: true`.
- **The derived set id `<project>-scripts` is reserved.** A store set with that id makes
  `write_script` refuse `conflict`.

- **Tests that read one Mac's files are opt-in** (AUD-02): `test-this-mac/`, run by `scripts/test-this-mac.sh`, never by
  `npm test` or CI; a missing file fails there. `test/conventions.test.ts` refuses `skipIf`/`runIf` in `test/`. The
  template byte check in it fails today: `create-console.ts` has drifted from the AppyTron template (noted 2026-11-03).
- **CI** (`.github/workflows/ci.yml`) runs typecheck + tests on PRs and main; pre-push runs `api:check` + typecheck.
- **The control server answers only `Host: 127.0.0.1:<port>` / `localhost:<port>`** (AUD-01, DNS rebinding); a token
  request whose `Origin` is not that host is refused.

## Decisions worth knowing

- **An agent may put a set or script on stage only while the talent is idle** (ADR-006):
  `stage_select` refuses `app_busy` when the talent moved in the last 2 minutes. The window
  applies it; confirm with `list_rigs → workspace.position`. Do not make `set_active_context`
  agent-callable instead: that forges the talent's own selection.

- **Teletubby displays scripts; it never writes or edits them itself.** Writing is Story Pilot's job
  (FliStudio), arriving via `write_script`. Any verb that would generate text or triggers belongs
  there, not here (David, 2026-09-23).
- **Opening is scoped to the open project** — the remembered set included (ADR-003, ADR-004).
  Do not reintroduce a cross-project fallback "so the stage is never empty"; that fallback put
  D03's script on stage under D01.
- **One project file with named scripts, not per-video files** (ADR-004). `video` is a tag,
  never resolved against disk.

---
Deep comprehension narrative for humans: [SYSTEM.md](./SYSTEM.md). It is not loaded into agent
context. Data shapes: [schema-mirror.md](./schema-mirror.md).

## Before you build: look in fli-core first

look-first: this app depends on `@flivideo/core` (fli-core). Before writing anything another Fli app might also need
(a FliTools client or door, a schema, a settings file, a key/help table, a note or capture gesture, a word list, an
error or refusal table, a machines list, a log or gaps file), check fli-core's index:
`/Users/davidcruwys/dev/ad/flivideo/fli-core/README.md` §"What is in it" and `docs/api-reference.md` (in an install:
`node_modules/@flivideo/core/README.md`). FliStudio's `extension-core` is the second shared home, for extension UI.
- It is there: use it. If it is awkward or too narrow, widen it in fli-core, not here.
- It is not there but another Fli app has it: move it into fli-core, then use it.
- Only then build it here, and say in the file header why it is app-local.
Why: the shared-drift review (6 Dec 2026) found the same idea built 2-5 times across the suite (FliTools clients,
the colour door, note capture, help tables, filler lists). Report:
`/Users/davidcruwys/dev/ad/brains/openrig/rigs/exec/flivideo/pages/shared-drift/report.md`

## Reliability pass (6 Dec 2026, branch `reliability`)

- **Heartbeat:** `<userData>/heartbeat.json` every 5 s (pid, event-loop `lagMs`, `cpuPct`, `rssMb`, voice on/engine/`lastTextAgoMs`,
  and `processes[]`: CPU per Electron process); one `heartbeat` log line a minute, or at once on lag > 500 ms / any CPU > 60%.
  A stale file = the main process stalled. `cpuPct` is MAIN only; the aligner runs in the renderer (`processes[type=Tab]`).
- **Quit:** `src/main/quit-guard.ts`. ⌘Q, the menu, `system_quit` and closing the last window all end in `will-quit`; the
  orderly stop gets 4 s, then `app.exit(0)`. Log lines `quit.asked` / `quit.stopped` / `quit.stuck`. The darwin
  "stay alive with no window" default is gone on purpose.
- **Superseded 13 Dec 2026:** the matcher below (3-of-4 agreement, `findFar`, relocation) is replaced by `src/core/voice-match.ts`; see `docs/voice-follow-v2-matcher.md`. The heartbeat and quit notes still hold.
- **Voice stall:** `aligner.step` logs `stalled`, `lost`, `hearMs`, and on a stall `heardTail` vs `expected`. After 3 stalled
  partials the driver relocates over the WHOLE script (6+ word run at the tail of the speech; see below); failing that
  the chip says "lost you". `status.downgraded` logs the clock-based drop from "following".
- `findFar` was a whole-script edit-distance scan per partial (~150 ms on 2,400 words); now memoised and limited to recent
  speech. It runs in the RENDERER (`voice-live.ts`), so it explains a pegged renderer, not a stalled main process or a
  refused port: the 02:59Z hang is still unexplained.
- **Relocation (review, 6 Dec):** forward wins (nearest copy ahead); backwards needs an 8+ word run that fits ONE place in
  the script, so a repeated phrase ("Have a think about…" twice in E01) or a common ad-lib never pulls the prompter back.
  `findFar` takes the run reaching furthest into the speech, then the NEAREST copy (it took the farthest).
