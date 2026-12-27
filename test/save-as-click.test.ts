import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SetupPanel from '../src/renderer/src/components/SetupPanel';
import { useProm } from '../src/renderer/src/store';
import { all, click, mount, submit, text, type, type El } from './mini-react';

/** N16: "+ Save as" has a Save button, and pressing it saves. */

const invoke = vi.fn();

beforeEach(() => {
  invoke.mockReset();
  invoke.mockImplementation(async ({ input }: { input: { id: string; label: string; layout: unknown } }) => ({
    ok: true,
    data: { rig: { id: input.id, label: input.label, layout: input.layout } },
  }));
  vi.stubGlobal('window', { appytron: { invoke } });
  useProm.setState({ setupOpen: true, rigs: [], rigId: null, set: null });
});
afterEach(() => vi.unstubAllGlobals());

const saves = () => invoke.mock.calls.filter(([request]) => request.capability === 'save_rig');
const nameBox = (tree: unknown): El[] =>
  all(tree, (el) => el.type === 'input' && el.props.placeholder === 'name this arrangement');
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const naming = () => {
  const panel = mount(SetupPanel);
  click(panel.tree(), '+ Save as');
  type(panel.tree(), 'name this arrangement', 'Desk one');
  return panel;
};

describe('N16: Save in "Save as"', () => {
  it('click Save: saved once, and the box closes', async () => {
    const panel = naming();
    click(panel.tree(), 'Save');
    await settle();
    expect(saves()).toHaveLength(1);
    expect(saves()[0]![0].input).toMatchObject({ id: 'desk-one', label: 'Desk one' });
    expect(nameBox(panel.tree())).toHaveLength(0);
    expect(text(panel.tree())).toContain('+ Save as');
  });

  it('press Save twice before it answers: still saved once', async () => {
    const panel = naming();
    const tree = panel.tree();
    click(tree, 'Save');
    click(tree, 'Save');
    await settle();
    expect(saves()).toHaveLength(1);
  });

  it('Enter still saves once', async () => {
    const panel = naming();
    submit(panel.tree(), 'Save');
    await settle();
    expect(saves()).toHaveLength(1);
    expect(nameBox(panel.tree())).toHaveLength(0);
  });
});
