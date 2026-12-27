import { describe, expect, it } from 'vitest';
import type { MajorTopic, Paragraph, Script, ScriptSet, Transcript } from '@shared/domain';
import { useProm } from '../src/renderer/src/store';

/**
 * A plain script (no story variant) rewritten while it is being read. Paragraph ids are positions,
 * minted on every write, so the reader is kept on their WORDS, not on the id.
 */

const ALPHA = 'Alpha is the opening line about the paper kite on the table.';
const BRAVO = 'Bravo folds the two corners until they meet in the middle.';
const CHARLIE = 'Charlie ties the long string through the little hole near the top.';
const DELTA = 'Delta carries the whole thing out onto the windy hill.';
const ECHO = 'Echo lets go and watches it climb above the old trees.';
const ZULU = 'Zulu is a brand new welcome nobody has heard before today.';

/** Two triggers per paragraph, ids positional like the app mints them. */
const transcriptOf = (texts: string[], triggerText: (p: number, k: number) => string = (p, k) => `cue ${p}.${k}`): Transcript => {
  const paragraphs: Paragraph[] = texts.map((text, i) => ({ id: `p${i + 1}`, text }));
  const topics: MajorTopic[] = [
    { id: 'm1', heading: 'A', minors: [{ id: 'm1-n1', heading: 'A', paragraphs }] },
  ];
  return {
    id: 'text',
    kind: 'provenance',
    corpus: 'as-written',
    talentId: null,
    source: 'test',
    topics,
    triggerSets: [
      {
        style: 'loose-keywords',
        authoredBy: 'agent',
        triggers: paragraphs.flatMap((p, i) =>
          [1, 2].map((k) => ({ id: `t${i + 1}-${k}`, text: triggerText(i + 1, k), paragraphId: p.id })),
        ),
      },
    ],
  };
};

const setOf = (transcript: Transcript): ScriptSet => ({
  id: 'set',
  title: 'Set',
  description: '',
  scripts: [
    { id: 'kite', n: 1, title: 'Kite intro', takeaway: 'T', summary: 'S', transcripts: [transcript] } as Script,
  ],
});

const s = () => useProm.getState();

/** The words in front of the reader, and which beat inside their paragraph. */
const reading = (): { words: string; beat: number } => {
  const transcript = s().set!.scripts[0]!.transcripts[0]!;
  const triggers = transcript.triggerSets[0]!.triggers;
  const current = triggers[s().step]!;
  const paragraphs = transcript.topics[0]!.minors[0]!.paragraphs;
  return {
    words: paragraphs.find((p) => p.id === current.paragraphId)!.text,
    beat: triggers.slice(0, s().step).filter((t) => t.paragraphId === current.paragraphId).length,
  };
};

/** On Charlie, second beat of the paragraph. */
const onCharlie = (): void => {
  useProm.setState({ requestedVariant: null, variantPlaces: {}, freshTranscripts: {}, cue: null, pendingPosition: null });
  s().load(setOf(transcriptOf([ALPHA, BRAVO, CHARLIE, DELTA, ECHO])));
  useProm.setState({ step: 5 });
  expect(reading()).toEqual({ words: CHARLIE, beat: 1 });
};

const rewrite = (texts: string[], triggerText?: (p: number, k: number) => string): void =>
  s().refresh(setOf(transcriptOf(texts, triggerText)));

describe('N6: a script rewritten mid-read keeps the reader on their words', () => {
  it('a paragraph added on top: still Charlie, same beat', () => {
    onCharlie();
    rewrite([ZULU, ALPHA, BRAVO, CHARLIE, DELTA, ECHO]);
    expect(reading()).toEqual({ words: CHARLIE, beat: 1 });
  });

  it('the one above deleted: still Charlie', () => {
    onCharlie();
    rewrite([ALPHA, CHARLIE, DELTA, ECHO]);
    expect(reading()).toEqual({ words: CHARLIE, beat: 1 });
  });

  it('the first one deleted: still Charlie', () => {
    onCharlie();
    rewrite([BRAVO, CHARLIE, DELTA, ECHO]);
    expect(reading()).toEqual({ words: CHARLIE, beat: 1 });
  });

  it('Charlie reworded lightly and moved down: still Charlie', () => {
    onCharlie();
    const reworded = 'Charlie ties the long string through the small hole near the top.';
    rewrite([ZULU, ALPHA, BRAVO, reworded, DELTA, ECHO]);
    expect(reading()).toEqual({ words: reworded, beat: 1 });
  });

  it('a trigger reworded elsewhere moves nothing', () => {
    onCharlie();
    rewrite([ALPHA, BRAVO, CHARLIE, DELTA, ECHO], (p, k) => (p === 1 ? `new ${k}` : `cue ${p}.${k}`));
    expect(s().step).toBe(5);
  });

  it('Charlie deleted: the next paragraph from its first beat, no cue skipped', () => {
    onCharlie();
    rewrite([ALPHA, BRAVO, DELTA, ECHO]);
    expect(reading()).toEqual({ words: DELTA, beat: 0 });
  });

  it('Charlie and the one above deleted: Delta is not skipped', () => {
    onCharlie();
    rewrite([ALPHA, DELTA, ECHO]);
    expect(reading()).toEqual({ words: DELTA, beat: 0 });
  });

  it('Charlie deleted and one added on top: nothing already read comes back', () => {
    onCharlie();
    rewrite([ZULU, ALPHA, BRAVO, DELTA, ECHO]);
    expect(reading()).toEqual({ words: DELTA, beat: 0 });
  });

  it('Charlie replaced by new words in the same place: the new words, from their first beat', () => {
    onCharlie();
    rewrite([ALPHA, BRAVO, ZULU, DELTA, ECHO]);
    expect(reading()).toEqual({ words: ZULU, beat: 0 });
  });

  it('Charlie deleted with nothing after it: the end of what is left, not a second reading', () => {
    onCharlie();
    rewrite([ALPHA, BRAVO]);
    expect(reading()).toEqual({ words: BRAVO, beat: 1 });
  });

  it('paragraphs that share most of their words: a deleted one is not taken for its neighbour', () => {
    const alike = (name: string): string => `${name} is the part where the paper kite goes up over the windy hill, take ${name}.`;
    const [a, b, c, d, e] = ['alpha', 'bravo', 'charlie', 'delta', 'echo'].map(alike) as [string, string, string, string, string];
    const on = (texts: string[]): { words: string; beat: number } => {
      s().load(setOf(transcriptOf([a, b, c, d, e])));
      useProm.setState({ step: 5 });
      rewrite(texts);
      return reading();
    };
    expect(on([a, b, d, e])).toEqual({ words: d, beat: 0 });
    expect(on([a, d, e])).toEqual({ words: d, beat: 0 });
    expect(on([ZULU, a, b, d, e])).toEqual({ words: d, beat: 0 });
    expect(on([a, b])).toEqual({ words: b, beat: 1 });
    const reworded = c.replace('windy', 'breezy');
    expect(on([ZULU, a, b, reworded, d, e])).toEqual({ words: reworded, beat: 1 });
  });
});
