import { describe, expect, it } from 'vitest';
import type { Script, ScriptSet, Transcript } from '@shared/domain';
import { useProm } from '../src/renderer/src/store';

/** N14: the "new, not looked at" dot goes when the script is opened. */

const transcript = (words: string): Transcript => ({
  id: 'text',
  kind: 'provenance',
  corpus: 'as-written',
  talentId: null,
  source: 'test',
  topics: [{ id: 'm1', heading: 'A', minors: [{ id: 'm1-n1', heading: 'A', paragraphs: [{ id: 'p1', text: words }] }] }],
  triggerSets: [],
});
const script = (id: string, n: number): Script =>
  ({ id, n, title: id, takeaway: 'T', summary: 'S', transcripts: [transcript(`Words of ${id}.`)] }) as Script;
const setOf = (...ids: string[]): ScriptSet => ({
  id: 'set',
  title: 'Set',
  description: '',
  scripts: ids.map((id, i) => script(id, i + 1)),
});

const s = () => useProm.getState();
const dots = () => Object.keys(s().freshTranscripts).sort();

describe('N14: the new-script dot', () => {
  const arrive = () => {
    useProm.setState({ freshTranscripts: {}, pendingPosition: null, requestedVariant: null, cue: null });
    s().load(setOf('first'));
    s().refresh(setOf('first', 'second', 'third'));
    expect(dots()).toEqual(['second', 'third']);
  };

  it('open a new script: its dot goes, the unopened one keeps its own', () => {
    arrive();
    s().selectScript('second');
    expect(dots()).toEqual(['third']);
  });

  it('the same by stepping to the next script', () => {
    arrive();
    s().goToNextScript();
    expect(dots()).toEqual(['third']);
  });
});
