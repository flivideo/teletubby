import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/**
 * Quit completes with the worker pool dead (6 Dec 2026, hang-rca.md: quit closed the door, then waited forever on an
 * async read of control.json; the process never left). Measured 7 Dec on the M2: with even one read parked on the
 * pool, Electron's app.exit() and Node's process.exit() both hang in teardown, so the force-exit alone is not enough.
 *
 * Runs in a CHILD process: killing the pool in-process would hang this test file.
 */
const MAIN = resolve(__dirname, '../src/main');
const CHILD = resolve(__dirname, 'fixtures/voice-pipe/quit-dead-pool.mjs');
const dir = mkdtempSync(join(tmpdir(), 'tt-quit-deadpool-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function quitWithDeadPool(mode: 'watchdog' | 'nowatchdog', control: string, limitMs: number) {
  return new Promise<{
    out: string;
    signal: NodeJS.Signals | null;
    endedOnItsOwn: boolean;
    controlLeftAtExit: boolean;
  }>((done) => {
    const child = spawn(process.execPath, ['--no-warnings', CHILD, MAIN, control, mode], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    let endedOnItsOwn = true;
    const timer = setTimeout(() => {
      endedOnItsOwn = false;
      child.kill('SIGKILL');
    }, limitMs);
    child.on('exit', (_code, signal) => {
      clearTimeout(timer);
      done({ out, signal, endedOnItsOwn, controlLeftAtExit: existsSync(control) });
    });
  });
}

describe('quit with the worker pool dead', () => {
  it('control.json is gone and the process ends within 5 s', async () => {
    const r = await quitWithDeadPool('watchdog', join(dir, 'a.json'), 5000);
    expect(r.out).toContain('pool dead'); // the simulation is real
    expect(r.out).toContain('quit.stuck'); // the stop hung on the pool, the guard forced it
    expect(r.controlLeftAtExit).toBe(false);
    expect(r.endedOnItsOwn).toBe(true);
    expect(r.signal).toBe('SIGKILL'); // process.exit hung; the watchdog ended it
  }, 10000);

  it('control: without the watchdog the forced exit hangs (why the watchdog exists)', async () => {
    const r = await quitWithDeadPool('nowatchdog', join(dir, 'b.json'), 3000);
    expect(r.out).toContain('quit.stuck');
    expect(r.controlLeftAtExit).toBe(false); // removed synchronously even so
    expect(r.endedOnItsOwn).toBe(false);
  }, 10000);
});
