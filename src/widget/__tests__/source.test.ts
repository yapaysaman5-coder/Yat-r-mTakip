import { describe, expect, it, jest } from '@jest/globals';

import type { WidgetSnapshot } from '@/data/view/widgetView';
import { useSettings } from '@/state/settings';

import { drawWidget } from '../source';

jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: { getItemSync: () => null, setItemSync: () => {}, removeItemSync: () => {} },
}));

const SNAP: WidgetSnapshot = {
  portfolio: 'Benim',
  empty: false,
  total: '₺125.400',
  change: '+₺1.250',
  changePct: '+%1,01',
  tone: 'up',
  rows: [{ symbol: 'THYAO', value: '₺50.000', change: '+%2,00', tone: 'up' }],
  priceTime: '14:32',
};

const drawn = () => JSON.stringify(drawWidget(SNAP, { width: 360, height: 170 }));

describe('drawing the widget', () => {
  it('hides amounts chosen hidden after the figures were read', () => {
    useSettings.setState({ privacyMode: false, startHidden: false, lockEnabled: false });
    expect(drawn()).toContain('₺125.400');
    useSettings.setState({ privacyMode: true });
    expect(drawn()).not.toContain('₺');
    useSettings.setState({ privacyMode: false, startHidden: true });
    expect(drawn()).not.toContain('₺');
  });

  it('hides amounts while the app lock is on: the home screen is not behind it', () => {
    useSettings.setState({ privacyMode: false, startHidden: false, lockEnabled: true });
    expect(drawn()).not.toContain('₺');
    expect(drawn()).toContain('%1,01');
  });
});
