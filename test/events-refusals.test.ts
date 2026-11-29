import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type * as FliCore from '@flivideo/core';
import { createRecorder } from '@flivideo/core/testing';
import { MemoryRepository, createCore } from '@core/index';
import { startControlServer } from '../src/main/control-server';

/**
 * A REFUSAL RULE TELETUBBY HAS NEVER HEARD OF. Core's `answerJsonRpc` is given one more reason to refuse (here:
 * notifications) and the refused call must still be recorded once — the door may not keep its own copy of the rules.
 */
vi.mock('@flivideo/core', async (original) => {
  const core = await original<typeof FliCore>();
  const answerJsonRpc: typeof core.answerJsonRpc = (body, call, options) =>
    core.answerJsonRpc(body, call, { ...options, refuseNotifications: true });
  return { ...core, answerJsonRpc };
});

describe('refusals are core’s to decide', () => {
  it('records a call core refuses for a new reason, once, and one it accepts, once', async () => {
    const recorder = createRecorder();
    const core = createCore({
      repository: new MemoryRepository({ version: 1, sets: [], talents: [] }),
      publish: recorder.publish,
      rollUpMs: 0,
    });
    const directory = mkdtempSync(join(tmpdir(), 'teletubby-events-refusals-'));
    const handle = await startControlServer({
      core,
      userDataPath: directory,
      appVersion: 't',
      port: 0,
    });
    try {
      const response = await fetch(`http://127.0.0.1:${handle.port}/api/rpc`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${handle.token}` },
        body: JSON.stringify([
          { jsonrpc: '2.0', method: 'set.list' },
          { jsonrpc: '2.0', id: 1, method: 'rig.list' },
        ]),
      });
      await response.arrayBuffer();
      expect(recorder.events.map((e) => e.tool)).toEqual(['set.list', 'rig.list']);
    } finally {
      await handle.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
