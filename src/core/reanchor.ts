/**
 * Where is the talent, after the words changed underneath them?
 *
 * Paragraph ids are positions (`p1..pN`, minted on every write), so after a new
 * version an id can name a different paragraph. The words are what the talent
 * was reading, so the words are the anchor.
 *
 * Pure, and renderer-safe: no node imports.
 */

interface Para {
  id: string;
  text: string;
}

const MIN_OVERLAP = 0.5;

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];

/** Dice coefficient over word counts: 1 is the same words, 0 is none in common. */
export function wordOverlap(a: string, b: string): number {
  const left = wordsOf(a);
  const right = wordsOf(b);
  if (left.length === 0 || right.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const word of left) counts.set(word, (counts.get(word) ?? 0) + 1);
  let shared = 0;
  for (const word of right) {
    const left_ = counts.get(word) ?? 0;
    if (left_ > 0) {
      shared += 1;
      counts.set(word, left_ - 1);
    }
  }
  return (2 * shared) / (left.length + right.length);
}

/**
 * Where `before[at]` still is in `after`: the same text (nearest), else the best overlap of at least a half. -1 = gone.
 * A paragraph that stood elsewhere in `before`, word for word, is that one, never this one reworded.
 */
function indexOfSame(before: Para[], at: number, after: Para[]): number {
  const text = before[at]?.text ?? '';
  const distance = (index: number): number => Math.abs(index - at);

  let exact = -1;
  after.forEach((paragraph, index) => {
    if (paragraph.text === text && (exact < 0 || distance(index) < distance(exact))) exact = index;
  });
  if (exact >= 0) return exact;

  const others = new Set(before.filter((_, i) => i !== at).map((paragraph) => paragraph.text));
  let best = -1;
  let bestScore = 0;
  after.forEach((paragraph, index) => {
    if (others.has(paragraph.text)) return;
    const score = wordOverlap(text, paragraph.text);
    if (score < MIN_OVERLAP) return;
    if (score > bestScore || (score === bestScore && distance(index) < distance(best))) {
      best = index;
      bestScore = score;
    }
  });
  return best;
}

/**
 * `same`: the paragraph being read, wherever it moved to.
 * `next`: that paragraph is gone; this is the next thing to say.
 * `read`: it is gone and nothing follows; this is the last paragraph, already said.
 */
export type Landing = { id: string; is: 'same' | 'next' | 'read' };

/**
 * Where the talent lands in `after`. When their paragraph is gone, its place is
 * counted from the neighbours that are still there, not from its old number:
 * other paragraphs may have been added or removed in the same write.
 */
export function landingOf(before: Para[], id: string, after: Para[]): Landing | null {
  if (after.length === 0) return null;
  const at = Math.max(
    0,
    before.findIndex((paragraph) => paragraph.id === id),
  );
  const same = indexOfSame(before, at, after);
  if (same >= 0) return { id: after[same]!.id, is: 'same' };

  let earlier = -1;
  let place = at;
  for (let i = at - 1; i >= 0 && earlier < 0; i -= 1) {
    earlier = indexOfSame(before, i, after);
    if (earlier >= 0) place = earlier + (at - i);
  }
  for (let i = at + 1; i < before.length; i += 1) {
    const later = indexOfSame(before, i, after);
    if (later > earlier) {
      place = Math.min(place, later);
      break;
    }
  }
  const last = after.length - 1;
  if (place > last && earlier === last) return { id: after[last]!.id, is: 'read' };
  return { id: after[Math.min(place, last)]!.id, is: 'next' };
}

/** The paragraph in `after` that the talent's paragraph became, or the next thing to say. */
export function reanchorParagraph(before: Para[], id: string, after: Para[]): string | null {
  return landingOf(before, id, after)?.id ?? null;
}
