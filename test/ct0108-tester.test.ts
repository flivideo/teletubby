import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * CT-0108 (Tester): what create-console-home.test.ts does not reach — the seam behaves for a home that does not exist
 * yet. The checks that read files outside this repo (the AppyTron template, the segment-writer skill, a run log) are
 * in test-this-mac/ and run only on request: `scripts/test-this-mac.sh` (AUD-02). Nothing here skips.
 */

// ── 1. the pre-step ────────────────────────────────────────────────────────────────────────────────────────────────

const calls: string[] = [];
const setPath = vi.fn((name: string, value: string) => calls.push(`setPath ${name} ${value}`));
const warn = vi.fn();
vi.mock('electron', () => ({
  app: {
    setPath,
    whenReady: vi.fn(async () => {
      calls.push('whenReady');
    }),
    on: vi.fn(),
    quit: vi.fn(),
  },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: class {},
  shell: { openExternal: vi.fn() },
}));
vi.mock('@appydave/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@appydave/core')>();
  return {
    ...actual,
    createLogger: () => ({ warn, info: vi.fn(), error: vi.fn(), debug: vi.fn(), child: vi.fn() }),
  };
});

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'teletubby-ct0108-'));
  calls.length = 0;
  setPath.mockClear();
  warn.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

async function start() {
  const { createConsole } = await import('../src/main/create-console');
  await createConsole({ name: 'teletubby-ct0108', onReady: vi.fn() }).start();
}

describe('Feature: the CT-0043 pre-step is the template seam, adopted as is', () => {
  it('Scenario: given APPYTRON_HOME names folders that do not exist yet, when the console starts, then they are created private and the paths move', async () => {
    const home = join(root, 'not', 'there', 'yet');
    vi.stubEnv('APPYTRON_HOME', home);
    await start();
    expect(statSync(join(home, 'userData')).mode & 0o777).toBe(0o700);
    expect(statSync(join(home, 'pictures')).mode & 0o777).toBe(0o700);
    expect(setPath).toHaveBeenCalledWith('userData', join(home, 'userData'));
    expect(setPath).toHaveBeenCalledWith('pictures', join(home, 'pictures'));
  });

  it('Scenario: given APPYTRON_HOME is set, when the console starts, then it warns that this is an isolated run, naming the folder', async () => {
    vi.stubEnv('APPYTRON_HOME', root);
    await start();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain(`APPYTRON_HOME=${root}`);
  });

  it('Scenario: given APPYTRON_HOME is unset, when the console starts, then nothing is warned and nothing is created', async () => {
    vi.stubEnv('APPYTRON_HOME', '');
    await start();
    expect(warn).not.toHaveBeenCalled();
    expect(setPath).not.toHaveBeenCalled();
  });
});
