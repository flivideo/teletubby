/**
 * Core 0.49 (29 Nov 2026): a call that is refused or fails is a change, never one of the reads that worked; the window
 * and the app's own launch call are never anonymous.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { flushEvents } from '@flivideo/core';
import { assertFailureIsChange, createRecorder } from '@flivideo/core/testing';
import { MemoryRepository, createCore } from '@core/index';
import { TELETUBBY_EVENT_MANIFEST, SNAKE_NAME } from '@core/agent-layer';
import { callFromWindow } from '../src/main/ui-door';

const build = (repository: ConstructorParameters<typeof Object>[0], publish: ReturnType<typeof createRecorder>['publish']) =>
  createCore({ repository: repository as never, publish });
const empty = () => new MemoryRepository({ version: 1, sets: [], talents: [] });

describe('failed and refused calls', () => {
  it('a read that throws is a change', async () => {
    const recorder = createRecorder();
    const broken = new Proxy(empty(), { get: () => () => Promise.reject(new Error('broken')) });
    const core = build(broken, recorder.publish);
    await assertFailureIsChange({
      manifest: TELETUBBY_EVENT_MANIFEST,
      recorder,
      verb: 'set.list',
      acceptedPrincipal: 'agent:kit',
      callThroughSeam: (name, input, principal) =>
        core.invoke(SNAKE_NAME[name]!, input, { principal: 'agent', as: principal }),
    });
  });

  it('a read refused before the seam is a change; one that works is a read', async () => {
    const recorder = createRecorder();
    const core = build(empty(), recorder.publish);
    core.refused('set.list', {}, { principal: 'agent', as: 'agent:t' });
    await core.invoke('list_sets', {}, { principal: 'agent', as: 'agent:t' });
    await flushEvents();
    expect(recorder.events.map((e) => e.kind)).toEqual(['change', 'read']);
  });
});

describe('Teletubby’s own callers are named', () => {
  it('the window is human:ui', async () => {
    const recorder = createRecorder();
    await callFromWindow(build(empty(), recorder.publish), { capability: 'list_sets' });
    await flushEvents();
    expect(recorder.events.map((e) => e.principal)).toEqual(['human:ui']);
  });

  it('the launch call is app:teletubby-launch, and the agent surface accepts that name', async () => {
    expect(readFileSync(resolve('src/main/index.ts'), 'utf8')).toContain("as: 'app:teletubby-launch'");
    const recorder = createRecorder();
    const core = build(empty(), recorder.publish);
    const answer = await core.invoke('context_get', {}, { principal: 'agent', as: 'app:teletubby-launch' });
    expect(answer.ok).toBe(true);
    await flushEvents();
    expect(recorder.events.map((e) => e.principal)).toEqual(['app:teletubby-launch']);
  });
});
