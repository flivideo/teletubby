import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KYBERNESIS_PHASE_1 } from '@shared/script-set';
import { MemoryRepository, createCore, type LifecycleHooks } from '@core/index';

/**
 * A DRY RUN CHANGES NOTHING — for the verbs that act on the process, the window
 * or the session rather than the store: a dry-run quit used to really quit.
 */

const hooks = () => ({
  app: 'teletubby',
  version: '0.1.0-test',
  pid: 4242,
  startedAt: '2026-09-23T00:00:00.000Z',
  quit: vi.fn(),
  restart: vi.fn(),
});
const agent = { principal: 'agent', as: 'agent:claude' } as const;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe.each(['quit', 'restart'] as const)('system_%s with dryRun', (verb) => {
  it('says what it would do and never fires the hook', async () => {
    const host = hooks();
    const core = createCore({
      repository: new MemoryRepository(),
      lifecycle: host as LifecycleHooks,
    });
    const result = await core.invoke(`system_${verb}`, { dryRun: true }, agent);
    vi.runAllTimers();
    expect(host.quit).not.toHaveBeenCalled();
    expect(host.restart).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      ok: true,
      data: { applied: false, preview: { would: verb, pid: 4242 } },
    });
  });

  it('refuses while busy, as the real call would', async () => {
    const host = hooks();
    const repository = new MemoryRepository({
      version: 1,
      sets: [JSON.parse(JSON.stringify(KYBERNESIS_PHASE_1))],
      talents: [],
    });
    const core = createCore({ repository, lifecycle: host as LifecycleHooks });
    await core.invoke('set_active_context', { setId: KYBERNESIS_PHASE_1.id }, { principal: 'ui' });
    const result = await core.invoke(`system_${verb}`, { dryRun: true }, agent);
    expect(result).toMatchObject({ ok: false, error: { failureMode: 'app-busy' } });
  });

  it('refuses a dryRun that is not a boolean rather than acting', async () => {
    const host = hooks();
    const core = createCore({
      repository: new MemoryRepository(),
      lifecycle: host as LifecycleHooks,
    });
    const result = await core.invoke(`system_${verb}`, { dryRun: 'true' }, agent);
    vi.runAllTimers();
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
    expect(host.quit).not.toHaveBeenCalled();
    expect(host.restart).not.toHaveBeenCalled();
  });
});

describe('system_show with dryRun', () => {
  it('says what it would do and never touches the window', async () => {
    const show = vi.fn();
    const host = { ...hooks(), show };
    const core = createCore({
      repository: new MemoryRepository(),
      lifecycle: host as unknown as LifecycleHooks,
    });
    const result = await core.invoke('system_show', { dryRun: true }, agent);
    expect(show).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      ok: true,
      data: { applied: false, preview: { would: 'show' } },
    });
  });
});

describe('context_select with dryRun', () => {
  let root: string;
  beforeEach(() => {
    vi.useRealTimers();
    root = mkdtempSync(join(tmpdir(), 'teletubby-dryrun-'));
    mkdirSync(join(root, 'video-projects', 'v-demo', 'a01-one'), { recursive: true });
    mkdirSync(join(root, '.config', 'appydave'), { recursive: true });
    writeFileSync(
      join(root, '.config', 'appydave', 'brands.json'),
      // fli-core rejoins a `/Users/<anyone>` path under the current home.
      JSON.stringify({
        brands: {
          demo: {
            name: 'Demo',
            locations: { video_projects: '/Users/placeholder/video-projects/v-demo' },
          },
        },
      }),
    );
    vi.stubEnv('HOME', root);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  const get = async (core: ReturnType<typeof createCore>) => {
    const result = await core.invoke('context_get', {}, agent);
    return result.ok ? result.data : result.error;
  };

  it('previews the target, announces nothing and leaves the context alone', async () => {
    const core = createCore({ repository: new MemoryRepository() });
    const listener = vi.fn();
    core.onChange(listener);
    const result = await core.invoke(
      'context_select',
      { brand: 'demo', project: 'a01-one', dryRun: true },
      agent,
    );
    expect(result).toMatchObject({
      ok: true,
      data: {
        applied: false,
        context: null,
        preview: { would: 'select', changes: true, context: { project: 'a01-one' } },
      },
    });
    expect(listener).not.toHaveBeenCalled();
    expect(await get(core)).toEqual({ applied: false, context: null });
  });

  it('fails a refusal without recording it', async () => {
    const core = createCore({ repository: new MemoryRepository() });
    const result = await core.invoke(
      'context_select',
      { brand: 'nope', project: 'a01-one', dryRun: true },
      agent,
    );
    expect(result.ok).toBe(false);
    expect(await get(core)).toEqual({ applied: false, context: null });
  });
});
