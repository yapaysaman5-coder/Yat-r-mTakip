import { describe, expect, it } from '@jest/globals';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';

import type { WidgetSnapshot } from '@/data/view/widgetView';

import { createTaskHandler } from '../handler';

const snap = (total: string): WidgetSnapshot => ({
  portfolio: 'Benim',
  empty: false,
  total,
  change: '+₺1',
  changePct: '+%0,10',
  tone: 'up',
  rows: [],
  priceTime: null,
});

function run(
  widgetAction: WidgetTaskHandlerProps['widgetAction'],
  read: (refresh: boolean) => Promise<WidgetSnapshot | null>,
) {
  const drawn: string[] = [];
  const handler = createTaskHandler({
    read,
    draw: (s, info) => {
      expect(info.width).toBe(170);
      return { total: s?.total ?? 'mesaj' } as never;
    },
  });
  const done = handler({
    widgetAction,
    widgetInfo: { widgetName: 'Portfoy', widgetId: 1, width: 170, height: 170 } as never,
    renderWidget: (w) => drawn.push((w as unknown as { total: string }).total),
  });
  return done.then(() => drawn);
}

const stored = async (refresh: boolean) => snap(refresh ? 'yeni' : 'eski');

describe('widget task', () => {
  it('draws the stored figures at once, then again with fresh prices', async () => {
    expect(await run('WIDGET_ADDED', stored)).toEqual(['eski', 'yeni']);
    expect(await run('WIDGET_UPDATE', stored)).toEqual(['eski', 'yeni']);
  });

  it('a resize only redraws; a removal or a tap draws nothing', async () => {
    expect(await run('WIDGET_RESIZED', stored)).toEqual(['eski']);
    expect(await run('WIDGET_DELETED', stored)).toEqual([]);
    expect(await run('WIDGET_CLICK', stored)).toEqual([]);
  });

  it('a failed read keeps what is on screen; a new widget says to open the app', async () => {
    const broken = async () => {
      throw new Error('db');
    };
    expect(await run('WIDGET_UPDATE', broken)).toEqual([]);
    expect(await run('WIDGET_ADDED', broken)).toEqual(['mesaj']);
  });
});
