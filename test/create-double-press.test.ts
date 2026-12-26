import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SetupPanel from '../src/renderer/src/components/SetupPanel';
import { useProm, type SetSummary } from '../src/renderer/src/store';
import { click, mount, submit, text, type } from './mini-react';

/** N17: a second press while the first call is still running does nothing. */

const PROJECT = 'a01-paper-kites';

/** Answers as the core does: the first one works, a repeat of it is refused. Held back until `answer()`. */
const bridge = () => {
  const waiting: (() => void)[] = [];
  const done = new Set<string>();
  const invoke = vi.fn(
    ({ capability, input }: { capability: string; input: Record<string, string> }) =>
      new Promise((resolve) => {
        const key = `${capability} ${input.id ?? input.setId}`;
        waiting.push(() => {
          if (done.has(key) || input.id === 'taken')
            return resolve({ ok: false, error: { message: `"${input.id ?? input.setId}" already exists` } });
          done.add(key);
          resolve({ ok: true, data: { set: { id: input.id ?? input.setId } } });
        });
      }),
  );
  return {
    invoke,
    answer: async () => {
      for (const resolve of waiting.splice(0)) resolve();
      await new Promise((r) => setTimeout(r, 0));
    },
  };
};

let core: ReturnType<typeof bridge>;
beforeEach(() => {
  core = bridge();
  vi.stubGlobal('window', { appytron: { invoke: core.invoke } });
  useProm.setState({
    setupOpen: true,
    set: { id: PROJECT, title: 'Kites', description: '', scripts: [] },
    sets: [{ id: PROJECT, title: 'Kites', project: PROJECT, source: 'store', readOnly: false } as unknown as SetSummary],
    openProject: PROJECT,
    stageHold: null,
    requestedSetId: null,
  });
});
afterEach(() => vi.unstubAllGlobals());

const creating = (name: string) => {
  const panel = mount(SetupPanel);
  click(panel.tree(), '+ New project…');
  type(panel.tree(), 'd02-folder-name', name);
  return panel;
};

describe('N17: a doubled press in the Project row', () => {
  it('Create twice while the call is held back: one call, no message', async () => {
    const panel = creating('a04-box-kites');
    const tree = panel.tree();
    click(tree, 'Create');
    click(tree, 'Create');
    submit(tree, 'Create');
    await core.answer();
    expect(core.invoke).toHaveBeenCalledTimes(1);
    expect(text(panel.tree())).not.toContain('already exists');
    expect(useProm.getState().requestedSetId).toBe('a04-box-kites');
  });

  it('after a refusal it can be pressed again', async () => {
    const panel = creating('taken');
    click(panel.tree(), 'Create');
    await core.answer();
    expect(text(panel.tree())).toContain('already exists');
    click(panel.tree(), 'Create');
    await core.answer();
    expect(core.invoke).toHaveBeenCalledTimes(2);
  });

  it('Export twice: one call, no refusal', async () => {
    const panel = mount(SetupPanel);
    const tree = panel.tree();
    click(tree, 'Export ↧');
    click(tree, 'Export ↧');
    await core.answer();
    expect(core.invoke).toHaveBeenCalledTimes(1);
    expect(text(panel.tree())).not.toContain('already exists');
  });

  it('Rename twice: one call, no refusal', async () => {
    const panel = mount(SetupPanel);
    click(panel.tree(), 'Rename…');
    const tree = panel.tree();
    click(tree, 'Rename');
    click(tree, 'Rename');
    await core.answer();
    expect(core.invoke).toHaveBeenCalledTimes(1);
    expect(text(panel.tree())).not.toContain('already exists');
  });
});
