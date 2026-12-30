/**
 * An event says how its call ended (`ok`, `ms`): it is written when the call answers (fli-core `observer.timed`).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { flushEvents } from '@flivideo/core';
import { createRecorder } from '@flivideo/core/testing';
import { MemoryRepository, createCore, type CoreOptions } from '@core/index';
import { startControlServer } from '../src/main/control-server';
import { callFromWindow } from '../src/main/ui-door';

const empty = () => new MemoryRepository({ version: 1, sets: [], talents: [] });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const agent = { principal: 'agent', as: 'agent:t' } as const;

function setup(options: Partial<CoreOptions> = {}) {
  const recorder = createRecorder();
  const core = createCore({ repository: empty(), publish: recorder.publish, rollUpMs: 0, ...options });
  return { recorder, core };
}

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function door(options: Partial<CoreOptions> = {}, describeDoc?: () => unknown) {
  const { recorder, core } = setup(options);
  const directory = mkdtempSync(join(tmpdir(), 'teletubby-events-timed-'));
  const handle = await startControlServer({
    core,
    userDataPath: directory,
    appVersion: 't',
    port: 0,
    ...(describeDoc ? { describe: describeDoc } : {}),
  });
  cleanups.push(async () => {
    await handle.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const send = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(`http://127.0.0.1:${handle.port}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${handle.token}`, ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    await response.arrayBuffer();
    return response.status;
  };
  return { recorder, core, send };
}

describe('a call is timed to its answer', () => {
  it('is ok with the ms the handler took', async () => {
    const { recorder, core } = setup({
      lifecycle: {
        app: 'teletubby',
        version: 't',
        pid: 1,
        startedAt: '2026-01-01T00:00:00.000Z',
        show: async () => {
          await wait(30);
          return { visible: true, focused: true, minimized: false, created: false };
        },
        quit: () => {},
        restart: () => {},
      },
    });
    await core.invoke('system_show', {}, agent);
    expect(recorder.events).toMatchObject([{ tool: 'system.show', ok: true }]);
    expect(recorder.events[0]!.ms).toBeGreaterThanOrEqual(25);
  });
});

describe('one call, one event', () => {
  const broken = () =>
    new Proxy(empty(), { get: () => () => Promise.reject(new Error('a private message')) });

  it.each([
    ['the gate refuses', 'set_active_context', {}, {}, 'forbidden'],
    ['finds nothing', 'rename_set', { setId: 'none', title: 'x' }, {}, 'not-found'],
    ['asks for a dry run there is none of', 'list_sets', { dryRun: true }, {}, 'dry-run-unsupported'],
    ['fails inside', 'list_sets', {}, { repository: broken() }, 'internal'],
  ])('a call that %s is one event with ok false', async (_why, verb, input, options, error) => {
    const { recorder, core } = setup({ rollUpMs: 60_000, ...options });
    await core.invoke(verb, input, agent);
    await flushEvents();
    expect(recorder.events).toMatchObject([{ ok: false, error, kind: 'change', ms: expect.any(Number) }]);
    expect(recorder.events).toHaveLength(1);
    expect(JSON.stringify(recorder.events)).not.toContain('private');
  });

  it('a door’s refusal before the seam is one event through refused, with no ms', async () => {
    const { recorder, send } = await door();
    await send('/api/rpc', { jsonrpc: '2.0', id: 1, method: 'set.list', params: [] });
    await flushEvents();
    expect(recorder.events).toMatchObject([{ tool: 'set.list', ok: false, error: 'forbidden' }]);
    expect(recorder.events).toHaveLength(1);
    expect(recorder.events[0]!.ms).toBeUndefined();
  });
});

describe('every door that records', () => {
  it('the window says how its call ended', async () => {
    const { recorder, core } = setup();
    await callFromWindow(core, { capability: 'list_sets' });
    await flushEvents();
    expect(recorder.events).toMatchObject([{ principal: 'human:ui', ok: true, ms: expect.any(Number) }]);
  });

  it('/api/describe, which answers without the seam, says ok and ms', async () => {
    const { recorder, send } = await door({}, () => ({ app: 'teletubby' }));
    await send('/api/describe');
    await flushEvents();
    expect(recorder.events).toMatchObject([{ tool: 'system.describe', ok: true, ms: expect.any(Number) }]);
  });

  it('/api/describe that fails is one event with ok false', async () => {
    const { recorder, send } = await door({}, () => {
      throw new Error('a private message');
    });
    expect(await send('/api/describe')).toBe(500);
    await flushEvents();
    expect(recorder.events).toMatchObject([{ tool: 'system.describe', ok: false, error: 'internal' }]);
    expect(recorder.events).toHaveLength(1);
  });
});

describe('polls', () => {
  it('by one caller over HTTP, with no trace sent, are one event with ok and ms', async () => {
    const { recorder, send } = await door({ rollUpMs: 60_000 });
    for (let i = 0; i < 3; i++)
      await send('/api/invoke', { capability: 'list_sets' }, { 'x-fli-principal': 'agent:t' });
    await flushEvents();
    expect(recorder.events).toMatchObject([{ tool: 'set.list', count: 3, ok: true, ms: expect.any(Number) }]);
    expect(recorder.events).toHaveLength(1);
  });
});

describe('the caller’s ids', () => {
  it('a sent trace reaches the event unchanged, on both HTTP verb doors', async () => {
    const { recorder, send } = await door();
    await send('/api/invoke', { capability: 'list_sets' }, { 'x-fli-trace': 'trace-a' });
    await send('/api/rpc', { jsonrpc: '2.0', id: 1, method: 'set.list' }, { 'x-fli-trace': 'trace-b' });
    await flushEvents();
    expect(recorder.events.map((e) => [e.ids?.trace, e.ok])).toEqual([
      ['trace-a', true],
      ['trace-b', true],
    ]);
  });

  it('a run the door was given reaches the event unchanged', async () => {
    const { recorder, core } = setup();
    await core.invoke('list_sets', {}, { ...agent, ids: { trace: 'trace-a', run: 'run-1' } });
    await flushEvents();
    expect(recorder.events).toMatchObject([{ ok: true, ids: { trace: 'trace-a', run: 'run-1' } }]);
  });
});
