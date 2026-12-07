---
learning: never-read-a-fifo-through-fs-streams-it-parks-a-pool-thread-for-good
category: bug
severity: high
date: 2026-12-07
status: fixed
files:
  - src/main/voice/apple-bundle.ts
  - src/main/control-file-sync.ts
  - src/main/exit-watchdog.ts
  - src/main/sync-log.ts
  - src/main/index.ts
  - Procfile
---

# Never read a FIFO through fs streams: each one parks a worker thread for good

**The one-line version**: `fs.createReadStream` on a named pipe we also hold open for writing never
finishes, and `destroy()` cannot cancel it. Each finished voice session left one of libuv's 4 worker
threads stuck; the 4th voice-on took the last one, and the app stopped doing any file work, logging or
mic audio, while the window still drew (E01 take, 6 Dec 2026).

Root cause: brains `openrig/rigs/exec/flivideo/pages/teletubby-reliability/hang-rca.md`.
Fix report: `…/teletubby-reliability/fix-2026-12-07.md`.

## What we do now

1. **The helper pipes are `net.Socket`s on a non-blocking fd.** Event-driven (kqueue), no pool thread,
   `destroy()` really closes. Queued mic audio is capped (`MAX_QUEUED_PCM_BYTES`).
2. **The main log is synchronous** (`makeLogSync`): pino's default sonic-boom wrote through the pool,
   so the log went silent at the exact moment it was needed. The Procfile appends (`tee -a`, a
   `=== teletubby start` line per run) so a restart keeps the evidence.
3. **Quit removes `control.json` synchronously first** (`dropControlFile`), before anything that can wait.
4. **Exit has a watchdog.** Measured 7 Dec on the M2: with even ONE read parked, Electron 34's
   `app.exit()` and Node's `process.exit()` both hang in teardown. The 4 s force-exit alone could not
   have ended the 6 Dec process. A detached `sh` SIGKILLs us (only if the pid's start time still matches).

## The traps

- **Raising `UV_THREADPOOL_SIZE` is not a fix.** It moves the hang from the 4th voice-on to a later one.
- **Test it in a child process.** The fault kills the pool of whatever runs it; in-process it hangs the
  test file. `test/voice-pipe-pool.test.ts`, `test/quit-dead-pool.test.ts`, `test/sync-log.test.ts`.
- **A window that still draws proves nothing.** The main thread was free the whole time; only pool work stopped.
