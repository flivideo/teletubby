import { afterEach, describe, expect, it, vi } from 'vitest';
import { KYBERNESIS_PHASE_1 } from '@shared/script-set';
import App from '../src/renderer/src/App';
import { useProm, type SetSummary } from '../src/renderer/src/store';
import { mount } from './mini-react';

/**
 * N7: Create puts the new set on stage while the window is still handling the change it caused.
 * The "no longer open" line is only for the set on stage losing its own live copy.
 */

const PROJECT = 'a01-paper-kites';
const row = (id: string, source: 'project' | 'store'): SetSummary =>
  ({ id, title: id, project: id, source, readOnly: false, onDemand: true, scriptCount: 1 }) as unknown as SetSummary;
const content = (id: string) => ({ ...structuredClone(KYBERNESIS_PHASE_1), id });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The window, opened on a01's live copy. `during` runs while the change handler is waiting. */
const openWindow = async () => {
  let rows: SetSummary[] = [row(PROJECT, 'project')];
  let during: (() => void) | null = null;
  let changed: () => void = () => {};
  const invoke = vi.fn(async ({ capability, input }: { capability: string; input?: { setId: string } }) => {
    await settle();
    if (capability === 'context_get') return { ok: true, data: { context: { project: PROJECT } } };
    if (capability === 'list_sets') {
      during?.();
      during = null;
      return { ok: true, data: { sets: rows } };
    }
    if (capability === 'get_set') return { ok: true, data: content(input!.setId) };
    return { ok: false, error: { message: 'not in this test' } };
  });
  vi.stubGlobal('window', {
    appytron: { invoke, onControlChanged: (listener: () => void) => ((changed = listener), () => {}) },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  useProm.setState({ set: null, sets: [], stageHold: null, pendingPosition: null, requestedSetId: null });
  const app = mount(App);
  app.tree(0);
  app.runEffects();
  await vi.waitFor(() => expect(useProm.getState().set?.id).toBe(PROJECT));
  return {
    change: async (next: SetSummary[], meanwhile?: () => void) => {
      rows = next;
      during = meanwhile ?? null;
      invoke.mockClear();
      changed();
      await new Promise((resolve) => setTimeout(resolve, 30));
    },
  };
};

afterEach(() => vi.unstubAllGlobals());

describe('N7: creating a project', () => {
  it('while another project’s live copy is on stage: no message', async () => {
    const window_ = await openWindow();
    // What the panel does as soon as create_set answers: the new set goes on stage.
    await window_.change([row(PROJECT, 'project'), row('a03-wind-socks', 'store')], () =>
      useProm.getState().load(content('a03-wind-socks')),
    );
    expect(useProm.getState().set?.id).toBe('a03-wind-socks');
    expect(useProm.getState().stageHold).toBeNull();
  });

  it('a project really closed under the reader still says so', async () => {
    const window_ = await openWindow();
    await window_.change([row(PROJECT, 'store')]);
    expect(useProm.getState().stageHold?.message).toContain('this project is no longer open');
  });
});
