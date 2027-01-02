import { describe, expect, it } from '@jest/globals';

import { firedAlarms, sideOf, summaryDue, type AlarmRule } from '@/domain/alerts';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { DEMO_PORTFOLIO_ID, seedDemo } from '../demo/seed';
import { loadAlerts, saveAlert, setNotifyState, type Alert } from '../repo/alerts';
import { upsertQuotes } from '../repo/market';
import { upsertNews } from '../repo/news';
import { checkNotifications, wantsChecks, type Note, type NotifyPrefs } from '../service/alerts';

const NOW = Date.parse('2026-11-09T13:00:00Z'); // 16:00 Istanbul
const today = (h: number) => Date.parse(`2026-11-09T${String(h - 3).padStart(2, '0')}:00:00Z`);

const rule = (r: Partial<AlarmRule>): AlarmRule => ({
  id: 'a',
  kind: 'price',
  target: 'BIST:THYAO',
  direction: 'up',
  value: 300,
  repeat: false,
  enabled: true,
  firedDay: null,
  ...r,
});

describe('alarm rules', () => {
  const prices = new Map([['BIST:THYAO', { price: 310, prevClose: 290, time: NOW }]]);

  it('a price level fires on its side only', () => {
    expect(sideOf(320, 300)).toBe('up');
    expect(sideOf(280, 300)).toBe('down');
    expect(firedAlarms([rule({ value: 300 })], prices, new Map(), NOW)).toEqual([
      { id: 'a', price: 310, change: 310 / 290 - 1, off: true, day: '2026-11-09' },
    ]);
    expect(firedAlarms([rule({ value: 320 })], prices, new Map(), NOW)).toEqual([]);
    expect(firedAlarms([rule({ value: 320, direction: 'down' })], prices, new Map(), NOW)).toEqual([
      expect.objectContaining({ id: 'a' }),
    ]);
    expect(firedAlarms([rule({ value: 300, direction: 'down' })], prices, new Map(), NOW)).toEqual(
      [],
    );
  });

  it('a day’s move needs today’s price and the right direction', () => {
    const move = rule({ kind: 'move', value: 0.05, repeat: true });
    // +6,9 %
    expect(firedAlarms([move], prices, new Map(), NOW)).toEqual([
      expect.objectContaining({ id: 'a', off: false }),
    ]);
    expect(firedAlarms([{ ...move, direction: 'down' }], prices, new Map(), NOW)).toEqual([]);
    expect(firedAlarms([{ ...move, direction: 'both' }], prices, new Map(), NOW)).toHaveLength(1);
    expect(firedAlarms([{ ...move, value: 0.08 }], prices, new Map(), NOW)).toEqual([]);
    // Friday's move is not news on Monday.
    const old = new Map([
      ['BIST:THYAO', { price: 310, prevClose: 290, time: NOW - 3 * 86_400_000 }],
    ]);
    expect(firedAlarms([move], old, new Map(), NOW)).toEqual([]);
  });

  it('a portfolio’s move, once a day, and switched-off alarms stay quiet', () => {
    const p = rule({ kind: 'portfolio', target: 'main', value: 0.03, direction: 'down' });
    const change = new Map([['main', -0.035]]);
    expect(firedAlarms([p], prices, change, NOW)).toEqual([
      { id: 'a', price: null, change: -0.035, off: true, day: '2026-11-09' },
    ]);
    expect(firedAlarms([{ ...p, firedDay: '2026-11-09' }], prices, change, NOW)).toEqual([]);
    expect(firedAlarms([{ ...p, firedDay: '2026-11-08' }], prices, change, NOW)).toHaveLength(1);
    expect(firedAlarms([{ ...p, enabled: false }], prices, change, NOW)).toEqual([]);
  });

  it('the day’s summary is due once, after its time (Türkiye)', () => {
    expect(summaryDue(18 * 60 + 15, null, today(18))).toBe(false);
    expect(summaryDue(18 * 60 + 15, null, today(19))).toBe(true);
    expect(summaryDue(18 * 60 + 15, '2026-11-09', today(19))).toBe(false);
    expect(summaryDue(18 * 60 + 15, '2026-11-08', today(19))).toBe(true);
    // 14 and 15 November 2026 are a Saturday and a Sunday.
    expect(summaryDue(18 * 60 + 15, null, Date.parse('2026-11-14T17:00:00Z'))).toBe(false);
    expect(summaryDue(18 * 60 + 15, null, Date.parse('2026-11-15T17:00:00Z'))).toBe(false);
    expect(summaryDue(18 * 60 + 15, null, Date.parse('2026-11-16T17:00:00Z'))).toBe(true);
  });
});

const PREFS: NotifyPrefs = {
  kap: false,
  kapRoutine: false,
  summary: false,
  summaryAt: 18 * 60 + 15,
  portfolioId: null,
  privacy: false,
};

async function setup() {
  const db = openNodeDriver();
  await migrate(db);
  await seedDemo(db, { now: new Date(NOW) });
  return db;
}

const alert = (a: Partial<Alert>): Alert => ({
  id: 'x',
  kind: 'price',
  assetId: 'demo:THYAO',
  portfolioId: null,
  direction: 'up',
  value: 1,
  repeat: false,
  enabled: true,
  createdAt: NOW - 86_400_000,
  firedAt: null,
  firedDay: null,
  ...a,
});

describe('checking notifications', () => {
  it('sends a price alarm once and switches it off', async () => {
    const db = await setup();
    await upsertQuotes(db, [
      {
        assetId: 'demo:THYAO',
        price: 321.4,
        prevClose: 315,
        time: NOW - 60_000,
        source: 'test',
        delayMinutes: 15,
        endOfDay: false,
        fetchedAt: NOW,
      },
    ]);
    await saveAlert(db, alert({ id: 'p1', value: 320 }));
    await saveAlert(db, alert({ id: 'p2', value: 330 }));
    const sent: Note[] = [];
    const send = async (n: Note) => {
      sent.push(n);
    };
    const r = await checkNotifications(db, PREFS, { now: NOW, send });
    expect(r.fired).toEqual(['p1']);
    expect(sent).toEqual([
      {
        id: 'alert-p1',
        channel: 'alarm',
        title: 'THYAO ₺320,00 üstüne çıktı',
        body: 'Şu an ₺321,40 · bugün +%2,0',
        url: '/varlik/demo%3ATHYAO',
      },
    ]);
    const after = await loadAlerts(db);
    expect(after.find((a) => a.id === 'p1')).toMatchObject({ enabled: false, firedAt: NOW });
    expect(after.find((a) => a.id === 'p2')).toMatchObject({ enabled: true, firedAt: null });
    // Nothing again.
    expect((await checkNotifications(db, PREFS, { now: NOW + 60_000, send })).notes).toBe(0);
  });

  it('values the portfolio for its move alarm and the day’s summary; hides amounts if asked', async () => {
    const db = await setup();
    await saveAlert(
      db,
      alert({
        id: 'pf',
        kind: 'portfolio',
        assetId: null,
        portfolioId: DEMO_PORTFOLIO_ID,
        direction: 'both',
        value: 0.0001,
      }),
    );
    const sent: Note[] = [];
    const prefs = { ...PREFS, summary: true, portfolioId: DEMO_PORTFOLIO_ID, privacy: true };
    const r = await checkNotifications(db, prefs, {
      now: today(19),
      send: async (n) => {
        sent.push(n);
      },
    });
    expect(r.fired).toEqual(['pf']);
    expect(sent.map((n) => n.channel)).toEqual(['alarm', 'summary']);
    expect(sent[0].title).toMatch(/^Örnek Portföy bugün [+−]%\d/);
    expect(sent[1].title).toMatch(/^Günün özeti · Örnek Portföy [+−]%/);
    expect(sent[1].body).toMatch(/^en iyi \w+ [+−]%/);
    expect(sent.some((n) => n.body.includes('₺'))).toBe(false);
    // The summary went out today.
    const again = await checkNotifications(db, prefs, { now: today(20), send: async () => {} });
    expect(again.notes).toBe(0);
  });

  it('tells new KAP filings about held assets, from the moment it was switched on', async () => {
    const db = await setup();
    const prefs = { ...PREFS, kap: true };
    const sent: Note[] = [];
    const send = async (n: Note) => {
      sent.push(n);
    };
    // First run: only remembers the moment.
    await checkNotifications(db, prefs, { now: NOW, send });
    expect(sent).toEqual([]);
    await upsertNews(
      db,
      [
        {
          id: 'kap-1',
          source: 'kap',
          title: 'Özel Durum Açıklaması (Genel)',
          link: 'https://www.kap.org.tr/tr/Bildirim/1',
          publishedAt: NOW,
          assets: [{ id: 'demo:THYAO', strength: 'source' }],
        },
        {
          id: 'kap-2',
          source: 'kap',
          title: 'Haftalık rapor',
          link: 'https://www.kap.org.tr/tr/Bildirim/2',
          publishedAt: NOW,
          routine: true,
          assets: [{ id: 'demo:THYAO', strength: 'source' }],
        },
      ],
      NOW + 1_000,
    );
    await checkNotifications(db, prefs, { now: NOW + 2_000, send });
    expect(sent).toEqual([
      {
        id: 'kap-kap-1',
        channel: 'kap',
        title: 'KAP · THYAO',
        body: 'Özel Durum Açıklaması (Genel)',
        url: '/haberler',
      },
    ]);
    await checkNotifications(db, prefs, { now: NOW + 3_000, send });
    expect(sent).toHaveLength(1);
  });

  it('only runs when something is switched on', async () => {
    expect(wantsChecks([], PREFS)).toBe(false);
    expect(wantsChecks([alert({ enabled: false })], PREFS)).toBe(false);
    expect(wantsChecks([alert({})], PREFS)).toBe(true);
    expect(wantsChecks([], { ...PREFS, summary: true })).toBe(true);
    const db = await setup();
    await setNotifyState(db, 'x', '1');
  });
});
