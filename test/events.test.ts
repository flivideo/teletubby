import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createPublisher, flushEvents } from '@flivideo/core';
import {
  assertDoorEmits,
  assertEveryVerbEmits,
  assertTroubleNeverSlowsCalls,
  assertUnsafeInputsNeverAppear,
  createRecorder,
} from '@flivideo/core/testing';
import { CAPABILITIES } from '@shared/capabilities';
import { KYBERNESIS_PHASE_1, TALENTS } from '@shared/script-set';
import {
  MemoryRepository,
  createCore,
  type ChangeEvent,
  type Core,
  type CoreOptions,
  type LifecycleHooks,
} from '@core/index';
import { SNAKE_NAME, TELETUBBY_CAPABILITIES } from '../src/core/agent-layer';
import { startControlServer, type ControlServerHandle } from '../src/main/control-server';
import { callFromWindow } from '../src/main/ui-door';

/**
 * EVERY CALL IS RECORDED — one `tool-event/1` per call, from the real seam and from every door, through fli-core's
 * shared emitter. The event service is never needed: a recorder stands in, or a throwaway server on a free port.
 */

const store = (): MemoryRepository =>
  new MemoryRepository({
    version: 1,
    sets: [JSON.parse(JSON.stringify(KYBERNESIS_PHASE_1))],
    talents: JSON.parse(JSON.stringify(TALENTS)),
  });

/** The host process, doing nothing: the kit really calls `system_quit`. */
const host: LifecycleHooks = {
  app: 'teletubby',
  version: '0.1.0-test',
  pid: 4242,
  startedAt: '2026-11-29T00:00:00.000Z',
  quit: () => {},
  restart: () => {},
};

const build = (options: Partial<CoreOptions> = {}): Core =>
  createCore({ repository: store(), lifecycle: host, ...options });

// `context_select` resolves brands under HOME; the kit calls it, so HOME is a throwaway.
let home: string;
const realHome = process.env.HOME;
beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), 'teletubby-events-home-'));
  process.env.HOME = home;
});
afterAll(() => {
  process.env.HOME = realHome;
  rmSync(home, { recursive: true, force: true });
});

/** The kit speaks family.verb and a principal name; the seam takes a published name and a surface. */
const seam =
  (core: Core) =>
  (name: string, input: Record<string, unknown>, principal: string): Promise<unknown> =>
    core.invoke(SNAKE_NAME[name]!, input, {
      principal: principal.startsWith('human') ? 'ui' : 'agent',
      as: principal,
    });

describe('core’s test kit, on the real seam', () => {
  const kit = () => {
    const recorder = createRecorder();
    const core = build({ publish: recorder.publish });
    return { manifest: TELETUBBY_CAPABILITIES, recorder, callThroughSeam: seam(core) };
  };

  it('publishes exactly one valid event for every verb, refused and accepted', async () => {
    const report = await assertEveryVerbEmits(kit());
    expect(report).toEqual({ verbs: CAPABILITIES.length, events: CAPABILITIES.length * 2 });
  });

  it('never records an input that is not marked safe', async () => {
    await assertUnsafeInputsNeverAppear(kit());
  });

  it('takes no longer and fails no more with the event service down, slow or failing', async () => {
    await assertTroubleNeverSlowsCalls({
      build: (publish) => seam(build({ publish })),
      verb: 'system.status',
      principal: 'agent:test',
    });
  });
});

describe('what an event says', () => {
  const recorder = createRecorder();
  const core = build({ publish: recorder.publish });
  beforeEach(() => void recorder.events.splice(0));

  it('records reads, with the caller’s full name and the owner', async () => {
    await core.invoke('list_sets', {}, { principal: 'agent', as: 'agent:bruce@exec' });
    await core.invoke('list_sets', {}, { principal: 'ui' });
    await flushEvents(); // reads are held for roll-up
    expect(recorder.events.map((e) => [e.owner, e.tool, e.principal])).toEqual([
      ['teletubby', 'set.list', 'agent:bruce@exec'],
      ['teletubby', 'set.list', 'human:ui'],
    ]);
  });

  it('marks ids only — brand, project, video — and nothing that holds words or a title', async () => {
    const marked = Object.entries(TELETUBBY_CAPABILITIES)
      .flatMap(([verb, c]) => (c.logSafe ?? []).map((field) => `${verb}:${field}`))
      .sort();
    expect(marked).toEqual([
      'context.select:brand',
      'context.select:project',
      'script.write:project',
      'script.write:video',
      'set.create:project',
      'set.rename:project',
    ]);
    await core.invoke(
      'write_script',
      {
        name: 'A title',
        text: 'The words.',
        project: 'd01-demo',
        video: 'demo-video',
        id: 'a-title',
      },
      { principal: 'agent', as: 'agent:test' },
    );
    expect(recorder.events[0]!.params).toEqual({ project: 'd01-demo', video: 'demo-video' });
  });

  it('never records a refused human claim as a person', async () => {
    await core.invoke('list_sets', {}, { principal: 'agent', as: 'human:ui' });
    await core.invoke('list_sets', {}, { principal: 'agent', as: 'not a name' });
    expect(recorder.events.map((e) => e.principal)).toEqual(['agent:anonymous', 'agent:anonymous']);
  });

  it('records every safe id only in its id shape — free text is never kept, even on a refused call', async () => {
    const free = [
      'my private sentence',
      'A Pasted Title',
      'Title',
      '../escape',
      'a'.repeat(51),
      ' d01 ',
    ];
    const marked = Object.entries(TELETUBBY_CAPABILITIES).flatMap(([verb, c]) =>
      (c.logSafe ?? []).map((field) => ({ verb, field })),
    );
    for (const { verb, field } of marked)
      for (const value of free)
        await core.invoke(
          SNAKE_NAME[verb]!,
          { [field]: value },
          { principal: 'agent', as: 'agent:test' },
        );
    expect(recorder.events).toHaveLength(marked.length * free.length);
    expect(recorder.events.filter((e) => e.params !== undefined)).toEqual([]);
  });

  it('still records a brand key, a project code and a folder name', async () => {
    for (const input of [
      { brand: 'beauty-and-joy', project: 'd01' },
      { brand: 'appydave', project: 'd01-kybernesis-12-videos' },
    ])
      await core.invoke('context_select', input, { principal: 'agent', as: 'agent:test' });
    expect(recorder.events.map((e) => e.params)).toEqual([
      { brand: 'beauty-and-joy', project: 'd01' },
      { brand: 'appydave', project: 'd01-kybernesis-12-videos' },
    ]);
  });

  it('has one name for nobody, while the usage counts keep agent:http', async () => {
    const counted: string[] = [];
    const local = build({
      publish: recorder.publish,
      usage: { record: (_verb, principal) => void counted.push(principal) },
    });
    await local.invoke('list_sets', {}, { principal: 'agent' });
    await local.invoke('list_sets', {}, { principal: 'agent', as: 'human:ui' });
    await flushEvents();
    expect(recorder.events.map((e) => e.principal)).toEqual(['agent:anonymous', 'agent:anonymous']);
    expect(counted[0]).toBe('agent:http');
  });

  it('records a refusal before the handler, and does not record a name that is no verb', async () => {
    await core.invoke('set_active_context', {}, { principal: 'agent', as: 'agent:test' });
    await core.invoke('no_such_verb', {}, { principal: 'agent' });
    await core.invoke('constructor', {}, { principal: 'agent' });
    expect(recorder.events.map((e) => e.tool)).toEqual(['context.set-active']);
  });

  it('keeps the full name in the audit entry and the change event', async () => {
    const changes: ChangeEvent[] = [];
    const stop = core.onChange((event) => changes.push(event));
    await core.invoke(
      'rename_set',
      { setId: KYBERNESIS_PHASE_1.id, title: 'Renamed' },
      { principal: 'agent', as: 'agent:test' },
    );
    stop();
    expect(changes).toMatchObject([{ principal: 'agent', by: 'agent:test' }]);
    expect(core.audit.recent(1)).toMatchObject([{ principal: 'agent', by: 'agent:test' }]);
  });

  it('reaches an event service through core’s publisher', async () => {
    const bodies: string[] = [];
    const service: Server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => (body += chunk));
      request.on('end', () => {
        bodies.push(body);
        response.writeHead(200).end();
      });
    });
    await new Promise<void>((resolve) => service.listen(0, '127.0.0.1', resolve));
    const publisher = createPublisher({
      url: `http://127.0.0.1:${(service.address() as AddressInfo).port}`,
    });
    await build({ publish: publisher.publish }).invoke('list_rigs', {}, { principal: 'agent' });
    await flushEvents(); // hands the held read to this test's own publisher
    await publisher.close();
    service.close();
    expect(JSON.parse(bodies[0]!)).toMatchObject({
      owner: 'teletubby',
      tool: 'rig.list',
      principal: 'agent:anonymous',
    });
  });
});

describe('every way in', () => {
  const recorder = createRecorder();
  // Roll-up off: these tests read each event as its door sends it, in order.
  const core = build({ publish: recorder.publish, rollUpMs: 0 });
  let handle: ControlServerHandle;
  let directory: string;
  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'teletubby-events-door-'));
    handle = await startControlServer({
      core,
      userDataPath: directory,
      appVersion: 't',
      port: 0,
      describe: () => ({ described: true }),
    });
  });
  afterAll(async () => {
    await handle.close();
    rmSync(directory, { recursive: true, force: true });
  });
  beforeEach(() => void recorder.events.splice(0));

  const url = (path: string): string => `http://127.0.0.1:${handle.port}${path}`;
  const send = async (
    path: string,
    {
      body,
      headers = {},
      token = handle.token,
    }: { body?: unknown; headers?: Record<string, string>; token?: string } = {},
  ): Promise<number> => {
    const response = await fetch(url(path), {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    await response.arrayBuffer();
    return response.status;
  };
  const rpc = (method: string, extra: Record<string, unknown> = {}) => ({
    jsonrpc: '2.0',
    id: 1,
    method,
    ...extra,
  });

  it('publishes one event through each door: RPC, REST, REST shortcut and the window', async () => {
    await assertDoorEmits({
      recorder,
      verb: 'capabilities.describe',
      doors: {
        rpc: (verb) => send('/api/rpc', { body: rpc(verb) }),
        invoke: (verb) => send('/api/invoke', { body: { capability: SNAKE_NAME[verb] } }),
        capabilities: () => send('/api/capabilities'),
        window: (verb) => callFromWindow(core, { capability: SNAKE_NAME[verb]! }),
      },
      timeoutMs: 8000,
    });
  });

  it('the CLI (a shortcut onto fli) publishes two: rpc.discover, then the verb', async () => {
    // fli reads the live manifest before each call, so assertDoorEmits' "exactly one" cannot hold for it.
    await flushEvents();
    const before = recorder.events.length;
    await promisify(execFile)(process.execPath, [join(__dirname, '..', 'bin', 'teletubby.mjs'), 'call', SNAKE_NAME['capabilities.describe']!], {
      env: { PATH: process.env.PATH, TELETUBBY_CONTROL_FILE: handle.discoveryPath },
    });
    await flushEvents();
    const cli = recorder.events.slice(before).map((e) => JSON.stringify(e));
    expect(cli).toHaveLength(2);
    expect(cli[0]).toContain('rpc.discover');
    expect(cli[1]).toContain('capabilities.describe');
  });

  it('records /api/describe, which answers without the seam', async () => {
    await assertDoorEmits({
      recorder,
      verb: 'system.describe',
      doors: { describe: () => send('/api/describe') },
    });
  });

  it('carries the trace and the original caller from the headers', async () => {
    await send('/api/invoke', {
      body: { capability: 'list_sets' },
      headers: {
        'x-fli-principal': 'agent:flistudio',
        'x-fli-trace': 'trace-1',
        'x-fli-on-behalf-of': 'human:ui',
      },
    });
    expect(recorder.events).toMatchObject([
      { principal: 'agent:flistudio', ids: { trace: 'trace-1', user: 'human:ui' } },
    ]);
  });

  it.each(['agent:stale', 'human:ui', ''])(
    'a wrong token (caller says “%s”) is one event: nobody’s, with nothing the stranger sent',
    async (claimed) => {
      const wrong = {
        token: 'wrong',
        headers: {
          ...(claimed ? { 'x-fli-principal': claimed } : {}),
          'x-fli-trace': 'trace-stranger',
          'x-fli-on-behalf-of': 'human:ui',
        },
      };
      const brand = { brand: 'secret-brand' };
      expect(
        await send('/api/invoke', {
          ...wrong,
          body: { capability: 'context_select', input: brand },
        }),
      ).toBe(401);
      expect(await send('/api/rpc', { ...wrong, body: [rpc('set.list'), rpc('rig.list')] })).toBe(
        401,
      );
      expect(await send('/api/capabilities', wrong)).toBe(401);
      expect(recorder.events.map((e) => [e.tool, e.principal, e.params])).toEqual([
        ['context.select', 'agent:anonymous', undefined],
        ['set.list', 'agent:anonymous', undefined],
        ['capabilities.describe', 'agent:anonymous', undefined],
      ]);
      expect(JSON.stringify(recorder.events)).not.toMatch(
        /secret-brand|stale|trace-stranger|human:ui/,
      );
    },
  );

  it('a wrong token that names no verb of ours publishes nothing', async () => {
    expect(await send('/api/invoke', { token: 'wrong', body: { capability: 'free text' } })).toBe(
      401,
    );
    expect(await send('/api/rpc', { token: 'wrong', body: 'not a call' })).toBe(401);
    expect(recorder.events).toEqual([]);
  });

  it('records JSON-RPC refusals answered before the seam, once each', async () => {
    await send('/api/rpc', { body: rpc('set.list', { params: [] }) });
    await send('/api/rpc', { body: rpc('set.list', { params: 'no' }) });
    await send('/api/rpc', { body: rpc('list_sets') });
    await send('/api/rpc', {
      body: [rpc('set.list'), rpc('rig.list', { params: [] }), rpc('set.nope')],
    });
    expect(recorder.events.map((e) => e.tool).sort()).toEqual([
      'rig.list',
      'set.list',
      'set.list',
      'set.list',
      'set.list',
    ]);
  });

  it('records a mixed batch in request order', async () => {
    await send('/api/rpc', {
      body: [
        rpc('set.list', { params: [] }),
        rpc('rig.list'),
        rpc('list_talents'),
        rpc('set.nope'),
        rpc('talent.list'),
        rpc('pending.list', { params: [] }),
      ],
    });
    expect(recorder.events.map((e) => e.tool)).toEqual([
      'set.list',
      'rig.list',
      'talent.list', // the snake name as a method, refused, recorded under the verb's name
      'talent.list',
      'pending.list',
    ]);
  });

  it('does not let another site’s page write into the history through /api/describe', async () => {
    for (const site of ['cross-site', 'same-site'])
      expect(await send('/api/describe', { headers: { 'sec-fetch-site': site } })).toBe(200);
    expect(recorder.events).toEqual([]);
    for (const site of ['same-origin', 'none'])
      await send('/api/describe', { headers: { 'sec-fetch-site': site } });
    expect(recorder.events.map((e) => e.tool)).toEqual(['system.describe', 'system.describe']);
  });

  it('keeps /api/capabilities answering a caller whose name claims a person', async () => {
    expect(await send('/api/capabilities', { headers: { 'x-fli-principal': 'human:ui' } })).toBe(
      200,
    );
    expect(recorder.events).toMatchObject([{ principal: 'agent:anonymous' }]);
  });
});

describe('announce', () => {
  it('tells Tool Trail the manifest address once the door is up', async () => {
    let heard: (body: string) => void;
    const first = new Promise<string>((resolve) => (heard = resolve));
    const trail = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => (body += chunk));
      request.on('end', () => {
        response.writeHead(200).end();
        heard(body);
      });
    });
    await new Promise<void>((resolve) => trail.listen(0, '127.0.0.1', resolve));
    process.env.FLI_TOOLTRAIL_URL = `http://127.0.0.1:${(trail.address() as AddressInfo).port}`;
    const directory = mkdtempSync(join(tmpdir(), 'teletubby-events-announce-'));
    const handle = await startControlServer({
      core: build(),
      userDataPath: directory,
      appVersion: 't',
      port: 0,
    });
    try {
      expect(JSON.parse(await first)).toMatchObject({
        id: 'teletubby',
        manifest: { url: `http://127.0.0.1:${handle.port}/api/openrpc.json` },
      });
    } finally {
      delete process.env.FLI_TOOLTRAIL_URL;
      await handle.close();
      trail.closeAllConnections();
      trail.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('no way round the seam', () => {
  it('only core/index.ts builds the handlers', () => {
    const src = join(__dirname, '..', 'src');
    const users = (readdirSync(src, { recursive: true }) as string[])
      .filter(
        (file) =>
          /\.tsx?$/.test(file) && /\bcreateHandlers\b/.test(readFileSync(join(src, file), 'utf8')),
      )
      .sort();
    expect(users).toEqual(['core/handlers.ts', 'core/index.ts']);
  });
});
