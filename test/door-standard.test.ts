/**
 * THE DOOR STANDARD (fli-core v0.51.0): input parsed at the seam, one caller-name rule, a rate limit per caller, one
 * refusal shape, old names as aliases, `rpc.discover`, no silent dry run, and the manifest check on push.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { accessSync, constants, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type * as FliCore from '@flivideo/core';
import { assertAliasesResolve, assertKebabNames, createRecorder } from '@flivideo/core/testing';
import { CAPABILITIES } from '@shared/capabilities';
import { KYBERNESIS_PHASE_1, TALENTS } from '@shared/script-set';
import { MemoryRepository, createCore, type Core, type LifecycleHooks } from '@core/index';
import { DOTTED_NAME, SNAKE_NAME, TELETUBBY_CAPABILITIES, teletubbyOpenRpc } from '../src/core/agent-layer';
import { startControlServer, type ControlServerHandle } from '../src/main/control-server';

/** What the ★ fence was handed, call by call. The fence itself is core's, untouched. */
const fenced = vi.hoisted(() => [] as unknown[]);
vi.mock('@flivideo/core', async (original) => {
  const core = await original<typeof FliCore>();
  const authorize: typeof core.authorize = (name, contract, principal, input) => {
    fenced.push(input);
    return core.authorize(name, contract, principal, input);
  };
  return { ...core, authorize };
});

const store = (): MemoryRepository =>
  new MemoryRepository({
    version: 1,
    sets: [JSON.parse(JSON.stringify(KYBERNESIS_PHASE_1))],
    talents: JSON.parse(JSON.stringify(TALENTS)),
  });

const host = (): LifecycleHooks => ({
  app: 'teletubby',
  version: '0.1.0-test',
  pid: 4242,
  startedAt: '2026-12-01T00:00:00.000Z',
  quit: vi.fn(),
  restart: vi.fn(),
});

const as = (name?: string) => ({ principal: 'agent' as const, ...(name ? { as: name } : {}) });
const ui = { principal: 'ui' as const };

describe('input is parsed at the seam', () => {
  beforeEach(() => void fenced.splice(0));

  it('hands the ★ fence the parsed input, not the raw one', async () => {
    const core = createCore({ repository: store(), lifecycle: host() });
    await core.invoke('system_quit', { force: false, dryRun: true, extra: 'x' }, as('agent:t'));
    expect(fenced).toEqual([{ force: false, dryRun: true }]);
  });

  it('refuses bad input as invalid-input for every verb with a schema, the ones that read nothing included', async () => {
    const core = createCore({ repository: store(), lifecycle: host() });
    for (const verb of ['system_status', 'stage_get', 'voice_selftest']) {
      expect(await core.invoke(verb, 'nonsense', as('agent:t')), verb).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', failureMode: 'invalid-input', details: { issues: expect.any(Array) } },
      });
    }
  });

  it('keeps the older refusals ahead of it: a ★ verb with bad input is still forbidden', async () => {
    const core = createCore({ repository: store() });
    const result = await core.invoke('set_active_context', { step: 'x' }, as('agent:t'));
    expect(result).toMatchObject({ ok: false, error: { failureMode: 'forbidden' } });
  });
});

describe('dry run is honoured or refused, never ignored', () => {
  const layout = { visible: ['paragraph'], driven: 'paragraph' };

  it.each([
    ['set_active_context', { setId: KYBERNESIS_PHASE_1.id }],
    ['remember_layout', { layout: { ...layout, weights: { major: 1, minor: 1, triggers: 1, paragraph: 1 }, camera: 'left', text: 'stage', mirror: false, focus: false } }],
    ['approve_pending', { pendingId: 'PENDING' }],
  ])('%s from the window with dryRun does nothing and says dry-run-unsupported', async (verb, input) => {
    const core = createCore({ repository: store() });
    const preview = await core.invoke('delete_script', { setId: KYBERNESIS_PHASE_1.id, scriptId: KYBERNESIS_PHASE_1.scripts[0]!.id }, as('agent:t'));
    const pendingId = (preview as { data: { pendingId: string } }).data.pendingId;
    const sent = 'pendingId' in input ? { pendingId } : input;
    const state = async () => ({
      active: core.active.get(),
      document: await core.repository.read(),
      pending: await core.invoke('list_pending', {}, ui),
    });
    const before = JSON.stringify(await state());
    for (const dryRun of [true, 'true']) {
      const result = await core.invoke(verb, { ...sent, dryRun }, ui);
      expect(result).toMatchObject({
        ok: false,
        error: { code: 'dry_run_unsupported', failureMode: 'dry-run-unsupported' },
      });
    }
    expect(JSON.stringify(await state())).toBe(before);
    // `false` asks for the real thing, and gets it.
    expect(await core.invoke(verb, { ...sent, dryRun: false }, ui)).toMatchObject({ ok: true });
  });

  it('refuses it on every verb that declares no dry run, and the manifest says so', async () => {
    const core = createCore({ repository: store(), lifecycle: host() });
    for (const meta of CAPABILITIES) {
      const declared = TELETUBBY_CAPABILITIES[DOTTED_NAME[meta.name]!]!.failureModes;
      expect(declared.includes('dry-run-unsupported'), meta.name).toBe(!meta.supportsDryRun);
      if (meta.supportsDryRun) continue;
      const result = await core.invoke(meta.name, { dryRun: true }, ui);
      expect(result, meta.name).toMatchObject({ ok: false, error: { failureMode: 'dry-run-unsupported' } });
    }
  });

  it('still answers forbidden to an agent on a ★ verb', async () => {
    const core = createCore({ repository: store() });
    const result = await core.invoke('approve_pending', { pendingId: 'x', dryRun: true }, as('agent:t'));
    expect(result).toMatchObject({ ok: false, error: { failureMode: 'forbidden' } });
  });
});

describe('the rate limit is each caller’s own', () => {
  it('one agent at its limit does not stop another', async () => {
    const core = createCore({ repository: store(), clock: () => 1_000_000 });
    const write = (name: string) => core.invoke('rename_rig', { id: 'none', label: 'x' }, as(name));
    for (let i = 0; i < 120; i += 1) await write('agent:busy');
    expect(await write('agent:busy')).toMatchObject({ ok: false, error: { code: 'rate_limited' } });
    expect(await write('agent:quiet')).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(await write('cli')).toMatchObject({ ok: false, error: { code: 'not_found' } });
  });
});

describe('the caller’s name, by fli-core’s rule', () => {
  it.each([
    [undefined, true, 'agent:http'],
    ['agent:bruce@exec', true, 'agent:bruce@exec'],
    ['app:teletubby-launch', true, 'app:teletubby-launch'],
    ['cli', true, 'cli'],
    ['human', false, 'human'],
    ['human:ui', false, 'human:ui'],
    ['not a name', false, 'not a name'],
  ])('over HTTP, %s keeps its outcome', async (name, allowed, audited) => {
    const core = createCore({ repository: store() });
    const result = await core.invoke('list_sets', {}, as(name));
    expect(result.ok).toBe(allowed);
    if (!result.ok) expect(result.error.failureMode).toBe('forbidden');
    expect(core.audit.recent(1)[0]!.by).toBe(audited);
  });

  it('refuses a name longer than a history field holds', async () => {
    const core = createCore({ repository: store() });
    const result = await core.invoke('list_sets', {}, as(`agent:${'a'.repeat(5000)}`));
    expect(result).toMatchObject({ ok: false, error: { failureMode: 'forbidden' } });
  });
});

describe('both names, one verb', () => {
  const callThroughSeam = (core: Core) => (name: string, input: Record<string, unknown>, principal: string) =>
    core.invoke(name, input, { principal: principal.startsWith('human') ? 'ui' : 'agent', as: principal });

  it('declares each snake name as an alias, and the seam answers it', async () => {
    const aliases = Object.fromEntries(
      teletubbyOpenRpc().methods.map((m) => [m.name, (m as { 'x-aliases'?: string[] })['x-aliases']]),
    );
    expect(aliases['context.get']).toEqual(['context_get']);
    expect(aliases['rpc.discover']).toBeUndefined();
    expect(Object.values(aliases).filter(Boolean)).toHaveLength(CAPABILITIES.length - 1);
    const recorder = createRecorder();
    const core = createCore({ repository: store(), lifecycle: host(), publish: recorder.publish });
    await assertAliasesResolve({ manifest: TELETUBBY_CAPABILITIES, recorder, callThroughSeam: callThroughSeam(core) });
    assertKebabNames({ manifest: TELETUBBY_CAPABILITIES });
  });

  it('rpc.discover answers the manifest', async () => {
    const core = createCore({ repository: store() });
    expect(await core.invoke('rpc.discover', {}, as('agent:t'))).toEqual({ ok: true, data: teletubbyOpenRpc() });
    expect(SNAKE_NAME['rpc.discover']).toBe('rpc.discover');
  });
});

describe('the HTTP door', () => {
  let handle: ControlServerHandle;
  let directory: string;
  const post = async (path: string, body: unknown, token = handle.token) => {
    const response = await fetch(`http://127.0.0.1:${handle.port}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'x-fli-principal': 'agent:t' },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as any };
  };

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'teletubby-door-standard-'));
    handle = await startControlServer({
      core: createCore({ repository: store() }),
      userDataPath: directory,
      appVersion: 't',
      port: 0,
    });
  });
  afterAll(async () => {
    await handle.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it.each(['/api/invoke', '/api/rpc'])('answers a wrong token in JSON-RPC shape on %s, old fields kept', async (path) => {
    const answer = await post(path, {}, 'wrong');
    expect(answer.status).toBe(401);
    expect(answer.body).toMatchObject({
      ok: false,
      jsonrpc: '2.0',
      id: null,
      error: {
        code: 'permission_denied',
        message: expect.stringContaining('control.json'),
        data: { failureMode: 'unauthorized', code: -32042 },
      },
    });
  });

  it('answers the old snake name over JSON-RPC and the new one over /api/invoke', async () => {
    const rpc = await post('/api/rpc', { jsonrpc: '2.0', id: 1, method: 'list_sets' });
    expect(rpc.body.result.sets).toHaveLength(1);
    const invoke = await post('/api/invoke', { capability: 'set.list' });
    expect(invoke.body.data.sets).toHaveLength(1);
  });

  it('answers rpc.discover over JSON-RPC', async () => {
    const answer = await post('/api/rpc', { jsonrpc: '2.0', id: 1, method: 'rpc.discover' });
    expect(answer.body.result.methods.map((m: { name: string }) => m.name)).toContain('rpc.discover');
  });

  it('does not take an object’s own property for a verb', async () => {
    const rpc = await post('/api/rpc', { jsonrpc: '2.0', id: 1, method: 'toString' });
    expect(rpc.body.error.data.failureMode).toBe('unknown-capability');
    const invoke = await post('/api/invoke', { capability: 'constructor' });
    expect(invoke.body.error.failureMode).toBe('unknown-capability');
  });

  it('answers 400 to a dry run it cannot do', async () => {
    const answer = await post('/api/invoke', { capability: 'list_sets', input: { dryRun: true } });
    expect(answer.status).toBe(400);
    expect(answer.body.error.failureMode).toBe('dry-run-unsupported');
  });
});

describe('the shared library', () => {
  it('is pinned to v0.59.0 (the release tarball), and that is what is installed', () => {
    expect(JSON.parse(readFileSync(resolve('package.json'), 'utf8')).dependencies['@flivideo/core']).toMatch(/\/v0\.59\.0\/flivideo-core-0\.59\.0\.tgz$/);
    expect(JSON.parse(readFileSync(resolve('node_modules/@flivideo/core/package.json'), 'utf8')).version).toBe('0.59.0');
  });
});

describe('the pre-push hook', () => {
  it('runs the manifest check, and npm install turns it on', () => {
    const hook = resolve('.githooks/pre-push');
    expect(() => accessSync(hook, constants.X_OK)).not.toThrow();
    expect(readFileSync(hook, 'utf8')).toMatch(/^npm run --silent api:check$/m);
    const scripts = JSON.parse(readFileSync(resolve('package.json'), 'utf8')).scripts;
    expect(scripts.prepare).toBe('fli-skill hooks');
    expect(scripts['api:check']).toContain('api/openrpc.json is current');
  });
});
