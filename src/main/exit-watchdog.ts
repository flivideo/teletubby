import { spawn } from 'node:child_process';

/**
 * Make sure this process really ends after it has asked to exit.
 *
 * Measured on the M2, 7 Dec 2026, with Electron 34's main process: once a single read is parked on a libuv
 * worker thread (the 6 Dec voice-pipe fault, hang-rca.md), `app.exit(0)` and `process.exit(0)` BOTH hang — the
 * teardown waits for a thread that never returns. A JS timer cannot rescue a blocked main thread, so the rescue
 * lives in another process: a detached `sh` that waits, then SIGKILLs us if we are still here.
 *
 * It needs no worker pool (spawn is a direct syscall on the main thread). It kills only the exact process it was
 * armed for: it records our start time the moment it starts and compares it before killing, so a pid recycled in
 * the meantime is left alone. If we exit cleanly first, it finds nothing and ends.
 */
export function armExitWatchdog(afterMs: number, pid: number = process.pid): void {
  const seconds = Math.max(0.1, afterMs / 1000).toFixed(1);
  const script =
    `was=$(ps -p ${pid} -o lstart= 2>/dev/null) || exit 0; sleep ${seconds}; ` +
    `now=$(ps -p ${pid} -o lstart= 2>/dev/null) || exit 0; [ "$now" = "$was" ] && kill -9 ${pid}`;
  try {
    spawn('/bin/sh', ['-c', script], { detached: true, stdio: 'ignore' }).unref();
  } catch {
    /* no watchdog is no worse than before; the exit is still asked for */
  }
}
