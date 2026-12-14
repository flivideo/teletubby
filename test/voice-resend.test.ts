import { beforeEach, describe, expect, it } from 'vitest';
import { emptyOnDemandSet, scriptFromText, upsertOnDemand } from '../src/core/text-script';
import { createVoiceDriver } from '../src/core/voice-driver';
import { needsReanchor } from '../src/renderer/src/voice-live';
import { currentParagraphId, currentTranscript, useProm } from '../src/renderer/src/store';
import { paragraphsOf } from '../src/shared/domain';

/**
 * Scripts delivered on the fly (brief step 8): an agent re-sends a changed script while Teletubby is
 * open. The new words must load with no restart, the talent must not be moved, and voice-follow must
 * follow the NEW text from where the talent is (same paragraph id kept) or from the top of a new script.
 */
const s = () => useProm.getState();
const build = (id: string, paras: string[], version: number) => {
  const built = scriptFromText(
    { id, name: id, text: paras.join('\n\n'), variant: { id: 'main', label: 'long', version } },
    1,
  );
  if ('problem' in built) throw new Error(built.problem);
  return built.script;
};
const setWith = (...scripts: ReturnType<typeof build>[]) => {
  let set = emptyOnDemandSet('e01-payroll');
  for (const sc of scripts) set = upsertOnDemand(set, sc).set;
  return set;
};
const driverFor = () =>
  createVoiceDriver(
    paragraphsOf(currentTranscript(s())!).map((p) => ({ id: p.id, text: p.text })),
    currentParagraphId(s()),
  );

const OLD = ['Welcome to the payroll walkthrough today', 'First we open the pay run screen', 'Then we check every single timesheet', 'Finally we approve and send it'];
const NEW = ['Welcome to the payroll walkthrough today', 'First we open the brand new pay run screen', 'Then we check every single timesheet', 'Finally we approve and send it'];

beforeEach(() => {
  useProm.setState({ set: null, scriptId: null, transcriptId: null, style: null, step: 0, pendingPosition: null, cue: null, nudge: 0, contentSeq: 0 });
  s().load(setWith(build('intro', OLD, 1)));
});

describe('a script re-sent while the app is open', () => {
  it('loads the new words without a restart and bumps contentSeq; a new version starts at the top', () => {
    s().stepNext();
    const before = s().contentSeq;
    s().refresh(setWith(build('intro', NEW, 2)));
    expect(s().contentSeq).toBe(before + 1);
    expect(currentParagraphId(s())).toBe('p1');
    expect(paragraphsOf(currentTranscript(s())!)[1]!.text).toContain('brand new');
  });

  it('is a re-anchor trigger (so the aligner rebuilds on the new text) but voice\'s own advance is not', () => {
    const a = { step: 1, scriptId: 'intro', contentSeq: 0 };
    expect(needsReanchor(a, { ...a, contentSeq: 1 }, false, true)).toBe(true); // words changed
    expect(needsReanchor(a, { ...a, scriptId: 'other', step: 0 }, false, true)).toBe(true); // new script staged
    expect(needsReanchor(a, { ...a, step: 2 }, false, true)).toBe(true); // a press
    expect(needsReanchor(a, { ...a, step: 2 }, true, true)).toBe(false); // voice's own move
    expect(needsReanchor(a, { ...a, contentSeq: 1 }, false, false)).toBe(false); // voice off
  });

  it('the rebuilt driver follows the NEW text from where the talent is (the same version re-sent keeps p2)', () => {
    s().stepNext(); // p2
    s().refresh(setWith(build('intro', NEW, 1)));
    const d = driverFor();
    expect(d.paragraphId).toBe('p2');
    // the NEW words ("brand new") are what it matches: 7 words in, the cursor is after "brand"
    d.hear('first we open the brand', 0);
    expect(d.cursor).toEqual({ paragraphId: 'p2', wordInParagraph: 5 });
  });

  it('a new script staged next to it starts the aligner at the TOP of that script', () => {
    s().stepNext();
    s().refresh(setWith(build('intro', OLD, 1), build('outro', ['Thanks for watching all of this', 'See you next time'], 1)));
    s().selectScript('outro');
    expect(s().step).toBe(0);
    const d = driverFor();
    expect(d.paragraphId).toBe('p1');
    d.hear('thanks for watching', 0);
    expect(d.cursor).toEqual({ paragraphId: 'p1', wordInParagraph: 3 });
  });
});
