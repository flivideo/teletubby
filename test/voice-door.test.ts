import { describe, expect, it } from 'vitest';
import { KYBERNESIS_PHASE_1, TALENTS } from '@shared/script-set';
import { parseVoiceReport, type VoiceReport } from '@shared/voice';
import { CAPABILITIES } from '@shared/capabilities';
import { MemoryRepository, createCore, type LifecycleHooks } from '@core/index';

/** The read-only voice door (VS2, 13 Dec 2026): status and position — and nothing that drives voice. */

const store = (): MemoryRepository =>
  new MemoryRepository({ version: 1, sets: [JSON.parse(JSON.stringify(KYBERNESIS_PHASE_1))], talents: JSON.parse(JSON.stringify(TALENTS)) });

const report = (over: Partial<VoiceReport> = {}): VoiceReport => ({
  on: true,
  state: 'following',
  engine: 'apple',
  lastError: null,
  position: { paragraphId: 'p3', wordInParagraph: 7 },
  lastHeard: ['the', 'quick', 'brown'],
  ...over,
});
const host = (seen: ReturnType<NonNullable<LifecycleHooks['voiceReport']>>): LifecycleHooks => ({
  app: 'teletubby',
  version: 't',
  pid: 1,
  startedAt: '2026-12-13T00:00:00.000Z',
  quit: () => {},
  restart: () => {},
  voiceReport: () => seen,
});

describe('voice_status / voice_position', () => {
  it('say so when the window has not reported: absent is not "off"', async () => {
    const core = createCore({ repository: store(), lifecycle: host(null) });
    const s = await core.invoke('voice_status', {}, { principal: 'agent' });
    expect(s).toMatchObject({ ok: true, data: { reported: false, on: null, state: null } });
    const p = await core.invoke('voice_position', {}, { principal: 'agent' });
    expect(p).toMatchObject({ ok: true, data: { reported: false, paragraphId: null, lastHeard: [] } });
  });

  it('status: on/off, state, engine, last error', async () => {
    const at = Date.now();
    const core = createCore({ repository: store(), lifecycle: host({ report: report({ state: 'error', lastError: 'mic denied' }), reportedAt: at, lastTextAt: at - 1500 }) });
    const s = await core.invoke('voice_status', {}, { principal: 'agent' });
    expect(s).toMatchObject({ ok: true, data: { reported: true, on: true, state: 'error', engine: 'apple', lastError: 'mic denied' } });
    if (s.ok) expect((s.data as { lastTextAgoMs: number }).lastTextAgoMs).toBeGreaterThanOrEqual(1500);
  });

  it('position: paragraph id, word index, last heard words', async () => {
    const core = createCore({ repository: store(), lifecycle: host({ report: report(), reportedAt: Date.now(), lastTextAt: null }) });
    const p = await core.invoke('voice_position', {}, { principal: 'agent' });
    expect(p).toMatchObject({ ok: true, data: { reported: true, on: true, paragraphId: 'p3', wordInParagraph: 7, lastHeard: ['the', 'quick', 'brown'] } });
  });

  it('position is null while voice is off', async () => {
    const core = createCore({ repository: store(), lifecycle: host({ report: report({ on: false, state: 'off', position: null, lastHeard: [] }), reportedAt: 1, lastTextAt: null }) });
    const p = await core.invoke('voice_position', {}, { principal: 'agent' });
    expect(p).toMatchObject({ ok: true, data: { on: false, paragraphId: null, wordInParagraph: null } });
  });

  it('both are queries, on the agent surface, and there is NO voice verb that drives (start/stop/jump)', () => {
    const names = CAPABILITIES.map((c) => c.name);
    expect(names).toContain('voice_status');
    expect(names).toContain('voice_position');
    for (const n of ['voice_start', 'voice_stop', 'voice_jump', 'voice_toggle', 'voice_set_position']) expect(names).not.toContain(n);
    for (const n of ['voice_status', 'voice_position']) {
      const c = CAPABILITIES.find((x) => x.name === n)!;
      expect(c.kind).toBe('query');
    }
  });

  it('the IPC report is validated: junk is dropped, text is capped', () => {
    expect(parseVoiceReport(null)).toBeNull();
    expect(parseVoiceReport({ on: 'yes', state: 'off' })).toBeNull();
    expect(parseVoiceReport({ on: true, state: 'bogus' })).toBeNull();
    const r = parseVoiceReport({ on: true, state: 'following', engine: 'x', lastError: 'e'.repeat(1000), position: { paragraphId: 'p', wordInParagraph: -4.7 }, lastHeard: ['a', 5, 'b'] })!;
    expect(r.engine).toBeNull();
    expect(r.lastError!.length).toBe(300);
    expect(r.position).toEqual({ paragraphId: 'p', wordInParagraph: 0 });
    expect(r.lastHeard).toEqual(['a', 'b']);
  });
});
