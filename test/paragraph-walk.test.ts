import { beforeEach, describe, expect, it } from 'vitest';
import { emptyOnDemandSet, scriptFromText, upsertOnDemand } from '../src/core/text-script';
import {
  activeBeats,
  activeTriggers,
  currentParagraph,
  currentParagraphId,
  isLastStep,
  nextParagraph,
  useProm,
} from '../src/renderer/src/store';

/**
 * A script handed over with no trigger words (Story Pilot's E01, 5 Dec 2026): 14 paragraphs arrived and the
 * Paragraph lane showed "—", "beat 0/0". With nothing authored the paragraphs themselves are the beats. No
 * trigger is invented: the trigger column stays empty and says so.
 */

const WORDS = Array.from({ length: 14 }, (_, i) => `Paragraph number ${i + 1}.`);
const s = () => useProm.getState();

const setOf = (input: Parameters<typeof scriptFromText>[0]) => {
  const built = scriptFromText(input, 1);
  if ('problem' in built) throw new Error(built.problem);
  return upsertOnDemand(emptyOnDemandSet('e01-payroll'), built.script).set;
};
const plain = (words = WORDS) =>
  setOf({
    id: 'storypilot-project',
    name: 'Payroll',
    text: words.join('\n\n'),
    variant: { id: 'main', label: 'long', version: 9 },
  });

beforeEach(() => {
  useProm.setState({
    set: null,
    scriptId: null,
    transcriptId: null,
    style: null,
    step: 0,
    visible: ['major', 'minor', 'triggers', 'paragraph'],
    driven: 'paragraph',
    pendingPosition: null,
    cue: null,
    nudge: 0,
  });
  s().load(plain());
});

describe('a transcript with no trigger words walks its paragraphs', () => {
  it('opens on paragraph 1 of 14, with the next one peeking', () => {
    expect(activeBeats(s())).toHaveLength(14);
    expect(currentParagraph(s())?.text).toBe(WORDS[0]);
    expect(nextParagraph(s())?.text).toBe(WORDS[1]);
    expect(isLastStep(s())).toBe(false);
  });

  it('never invents a trigger word', () => {
    expect(activeTriggers(s())).toEqual([]);
  });

  it('steps through all 14 and stops at the end with a nudge', () => {
    for (let i = 1; i < 14; i++) {
      s().stepNext();
      expect(currentParagraph(s())?.text).toBe(WORDS[i]);
    }
    expect(isLastStep(s())).toBe(true);
    s().stepNext();
    expect(s().step).toBe(13);
    expect(s().nudge).toBe(1);
    s().stepPrev();
    expect(currentParagraphId(s())).toBe('p13');
  });

  it('walks them when the triggers zone is the driven one too', () => {
    useProm.setState({ driven: 'triggers' });
    s().stepNext();
    expect(currentParagraphId(s())).toBe('p2');
  });

  it('voice-follow can move it forward', () => {
    expect(s().voiceAdvance('p5')).toBe(true);
    expect(currentParagraphId(s())).toBe('p5');
  });

  it('keeps the talent on their paragraph when a new version arrives', () => {
    for (let i = 0; i < 4; i++) s().stepNext();
    s().refresh(plain(['A new opening.', ...WORDS]));
    expect(currentParagraph(s())?.text).toBe(WORDS[4]);
  });

  it('restores a remembered paragraph on reload', () => {
    useProm.setState({
      pendingPosition: {
        setId: 'e01-payroll-scripts',
        scriptId: 'storypilot-project',
        transcriptId: 'main',
        style: null,
        paragraphId: 'p7',
      },
    });
    s().load(plain());
    expect(currentParagraphId(s())).toBe('p7');
  });

  it('keeps the paragraph when triggers are authored for it later', () => {
    for (let i = 0; i < 2; i++) s().stepNext();
    s().refresh(
      setOf({
        id: 'storypilot-project',
        name: 'Payroll',
        text: WORDS.join('\n\n'),
        variant: { id: 'main', label: 'long', version: 10 },
        triggers: {
          style: 'loose-keywords',
          items: WORDS.flatMap((_, i) => [
            { text: `a${i}`, paragraph: i + 1 },
            { text: `b${i}`, paragraph: i + 1 },
          ]),
        },
      }),
    );
    expect(currentParagraphId(s())).toBe('p3');
    expect(activeTriggers(s())).toHaveLength(28);
  });
});
