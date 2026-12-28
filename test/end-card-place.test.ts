/**
 * The end card sits right under the last line: it is the last item INSIDE the trigger list, so the
 * list's empty space falls after it. Rendered to markup, so no DOM is needed.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TriggerZone } from '../src/renderer/src/components/Zones';

const render = (lines: string[]): string =>
  renderToStaticMarkup(
    createElement(TriggerZone, {
      triggers: lines.map((text, i) => ({ text, paragraphId: `p${i + 1}` })),
      step: lines.length - 1,
      rank: 'driven',
      focus: false,
    }),
  );

const cards = (html: string): number => html.match(/End of (this script|the set)/g)?.length ?? 0;

describe('end card placement', () => {
  it('is the last item in the trigger list, under the last line, and there is only one', () => {
    const html = render(['one square sheet', 'fold it over', 'now it flies']);
    const list = /<ol[^>]*>(.*)<\/ol>/s.exec(html)?.[1] ?? '';
    const lastItem = list.slice(list.lastIndexOf('<li'));
    expect(lastItem).toContain('End of the set');
    expect(list.indexOf('now it flies')).toBeLessThan(list.indexOf('End of the set'));
    expect(cards(html)).toBe(1);
  });

  it('with no triggers there is no list, and still one card after the notice', () => {
    const html = render([]);
    expect(html).not.toContain('<ol');
    expect(html.indexOf('No trigger words')).toBeLessThan(html.indexOf('End of the set'));
    expect(cards(html)).toBe(1);
  });
});
