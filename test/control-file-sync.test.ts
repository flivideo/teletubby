import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { KYBERNESIS_PHASE_1, TALENTS } from '@shared/script-set';
import { MemoryRepository, createCore } from '@core/index';
import { startControlServer } from '../src/main/control-server';
import { removeControlFileSync } from '../src/main/control-file-sync';

/** Quit takes control.json down synchronously, before anything that can wait (6 Dec 2026, hang-rca.md). */
const dir = mkdtempSync(join(tmpdir(), 'tt-control-sync-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const write = (name: string, body: unknown): string => {
  const f = join(dir, name);
  writeFileSync(f, typeof body === 'string' ? body : JSON.stringify(body));
  return f;
};

describe('removeControlFileSync — same rule as fli-core removeControlFile, no worker pool', () => {
  it('removes a file naming this pid', () => {
    const f = write('own.json', { port: 1, token: 't', pid: 4242 });
    expect(removeControlFileSync(f, 4242)).toBe(true);
    expect(existsSync(f)).toBe(false);
  });
  it("leaves a newer run's file alone", () => {
    const f = write('other.json', { port: 1, token: 't', pid: 9999 });
    expect(removeControlFileSync(f, 4242)).toBe(false);
    expect(JSON.parse(readFileSync(f, 'utf8')).pid).toBe(9999);
  });
  it('absent or unreadable is a quiet false', () => {
    expect(removeControlFileSync(join(dir, 'nope.json'), 1)).toBe(false);
    const f = write('junk.json', 'not json');
    expect(removeControlFileSync(f, 1)).toBe(false);
    expect(existsSync(f)).toBe(true);
  });
});

describe('the control server takes its file down before it waits on anything', () => {
  it('close() has removed control.json by the time it first yields', async () => {
    const handle = await startControlServer({
      core: createCore({
        repository: new MemoryRepository({
          version: 1,
          sets: [JSON.parse(JSON.stringify(KYBERNESIS_PHASE_1))],
          talents: JSON.parse(JSON.stringify(TALENTS)),
        }),
      }),
      userDataPath: join(dir, 'ud'),
      appVersion: '0.1.0-test',
      port: 0,
    });
    expect(existsSync(handle.discoveryPath)).toBe(true);
    const closing = handle.close();
    expect(existsSync(handle.discoveryPath)).toBe(false); // synchronous part of close(), before any await
    await closing;
    expect(handle.dropControlFile()).toBe(false); // idempotent
  });
});
