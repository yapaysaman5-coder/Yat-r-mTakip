import { describe, expect, it } from '@jest/globals';
import { buildWidgetTree } from 'react-native-android-widget/src/api/build-widget-tree';

import type { WidgetSnapshot } from '@/data/view/widgetView';
import { THEMES } from '@/theme/themes';

import { portfolioWidget, widgetRepresentation } from '../PortfolioWidget';

const SNAP: WidgetSnapshot = {
  portfolio: 'Benim',
  empty: false,
  total: '₺125.400',
  change: '+₺1.250',
  changePct: '+%1,01',
  tone: 'up',
  rows: [
    { symbol: 'THYAO', value: '₺50.000', change: '+%2,00', tone: 'up' },
    { symbol: 'AAPL', value: '₺40.000', change: '-%0,50', tone: 'down' },
    { symbol: 'BTC', value: '₺20.000', change: '%0,00', tone: 'flat' },
    { symbol: 'GAU', value: '₺10.000', change: '+%0,10', tone: 'up' },
  ],
  priceTime: '14:32',
};

const HIDDEN: WidgetSnapshot = {
  ...SNAP,
  total: null,
  change: null,
  rows: SNAP.rows.map((r) => ({ ...r, value: null })),
};

const colors = THEMES.okyanus.colors;
const SMALL = { width: 170, height: 170 };
const WIDE = { width: 360, height: 170 };

interface Node {
  props: {
    text?: string;
    color?: string;
    clickAction?: string;
    fontSize?: number;
    backgroundGradient?: { from: string; to: string };
    backgroundColor?: string;
  };
  children?: Node[];
}
const tree = (snap: WidgetSnapshot | null, size: { width: number; height: number }) =>
  buildWidgetTree(portfolioWidget(snap, size, colors)) as unknown as Node;
const nodes = (n: Node): Node[] => [n, ...(n.children ?? []).flatMap(nodes)];
const texts = (n: Node) => nodes(n).flatMap((x) => (x.props.text ? [x.props.text] : []));

describe('portfolio widget', () => {
  it('small: name, total, today’s change and the price time, no holdings', () => {
    const t = texts(tree(SNAP, SMALL));
    expect(t).toEqual(expect.arrayContaining(['Benim', '₺125.400', '▲ ₺1.250', '%1,01']));
    expect(t.join(' ')).toContain('14:32');
    expect(t).not.toContain('THYAO');
  });

  it('wide: the four holdings beside them, in the order given', () => {
    const t = texts(tree(SNAP, WIDE));
    expect(t.filter((x) => ['THYAO', 'AAPL', 'BTC', 'GAU'].includes(x))).toEqual([
      'THYAO',
      'AAPL',
      'BTC',
      'GAU',
    ]);
    expect(t).toContain('₺125.400');
  });

  it('a short wide widget lists only as many holdings as fit', () => {
    const t = texts(tree(SNAP, { width: 360, height: 70 }));
    expect(t).toContain('THYAO');
    expect(t).not.toContain('GAU');
  });

  it('a tap anywhere opens the app', () => {
    expect(tree(SNAP, SMALL).props.clickAction).toBe('OPEN_APP');
    expect(tree(null, SMALL).props.clickAction).toBe('OPEN_APP');
  });

  it('hidden amounts: the percent takes the total’s place', () => {
    for (const size of [SMALL, WIDE]) {
      const t = texts(tree(HIDDEN, size));
      expect(t).toContain('▲ %1,01');
      expect(t.join(' ')).not.toContain('₺');
    }
  });

  it('looks like the app’s main card: the theme’s gradient, white text, never a white box', () => {
    for (const id of ['okyanus', 'gece', 'gun', 'kraliyet'] as const) {
      const c = THEMES[id].colors;
      const root = buildWidgetTree(portfolioWidget(SNAP, WIDE, c)) as unknown as Node;
      expect(root.props.backgroundGradient).toMatchObject({
        from: c.heroGradient[0],
        to: c.heroGradient[2],
      });
      expect(root.props.backgroundColor).toBeUndefined();
      expect(nodes(root).find((n) => n.props.text === '₺125.400')?.props.color).toBe(c.heroText);
    }
  });

  it('as on that card, a triangle says the direction', () => {
    const t = texts(tree(SNAP, WIDE));
    expect(t).toEqual(expect.arrayContaining(['▲ %2,00', '▼ %0,50', '%0,00', '▲ %0,10']));
  });

  it('shrunk to one row it keeps the total and the change', () => {
    const t = texts(tree(SNAP, { width: 170, height: 72 }));
    expect(t).toEqual(expect.arrayContaining(['₺125.400', '▲ ₺1.250']));
    expect(t).not.toContain('Benim');
    expect(t.join(' ')).not.toContain('14:32');
  });

  it('a bigger widget draws bigger figures', () => {
    const size = (s: { width: number; height: number }) =>
      nodes(tree(SNAP, s)).find((n) => n.props.text === '₺125.400')!.props.fontSize!;
    expect(size({ width: 400, height: 220 })).toBeGreaterThan(size(WIDE));
    // Not at the cost of the width: a tall narrow one keeps the total inside.
    expect(size({ width: 150, height: 220 })).toBe(size({ width: 150, height: 150 }));
  });

  it('where the change does not fit, the pill keeps the percent alone', () => {
    const narrowWide = texts(tree(SNAP, { width: 260, height: 110 }));
    expect(narrowWide).toContain('▲ %1,01');
    expect(narrowWide).not.toContain('▲ ₺1.250');
    const huge = texts(tree({ ...SNAP, change: '+₺12.345.678' }, SMALL));
    expect(huge).toContain('▲ %1,01');
    expect(huge).not.toContain('▲ ₺12.345.678');
  });

  it('says what to do when there is nothing yet', () => {
    expect(texts(tree(null, SMALL)).join(' ')).toContain('Uygulamayı aç');
    expect(texts(tree({ ...SNAP, empty: true, rows: [] }, WIDE)).join(' ')).toContain(
      'Henüz işlem yok',
    );
  });

  it('a chosen theme is used day and night; "system" follows the phone', () => {
    const fixed = widgetRepresentation(SNAP, SMALL, 'gece', false);
    const background = (el: unknown) =>
      (buildWidgetTree(el as never) as unknown as Node).props.backgroundGradient;
    expect(background(fixed.light)).toEqual(background(fixed.dark));
    const system = widgetRepresentation(SNAP, SMALL, 'system', false);
    expect(background(system.light)).not.toEqual(background(system.dark));
  });
});
