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
  props: { text?: string; color?: string; clickAction?: string };
  children?: Node[];
}
const tree = (snap: WidgetSnapshot | null, size: { width: number; height: number }) =>
  buildWidgetTree(portfolioWidget(snap, size, colors)) as unknown as Node;
const nodes = (n: Node): Node[] => [n, ...(n.children ?? []).flatMap(nodes)];
const texts = (n: Node) => nodes(n).flatMap((x) => (x.props.text ? [x.props.text] : []));

describe('portfolio widget', () => {
  it('small: name, total, today’s change and the price time, no holdings', () => {
    const t = texts(tree(SNAP, SMALL));
    expect(t).toEqual(expect.arrayContaining(['Benim', '₺125.400', '+₺1.250', '+%1,01']));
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
      expect(t).toContain('+%1,01');
      expect(t.join(' ')).not.toContain('₺');
    }
  });

  it('colours follow the direction', () => {
    const t = nodes(tree(SNAP, WIDE));
    const colorOf = (text: string) => t.find((n) => n.props.text === text)?.props.color;
    expect(colorOf('+%2,00')).toBe(colors.up);
    expect(colorOf('-%0,50')).toBe(colors.down);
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
      (buildWidgetTree(el as never) as unknown as { props: { backgroundColor?: unknown } }).props
        .backgroundColor;
    expect(background(fixed.light)).toEqual(background(fixed.dark));
    const system = widgetRepresentation(SNAP, SMALL, 'system', false);
    expect(background(system.light)).not.toEqual(background(system.dark));
  });
});
