import { describe, expect, it } from '@jest/globals';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { getPortfolio } from '../repo/portfolios';
import { upsertCloses } from '../repo/prices';
import { exportBackup, importBackup, parseBackup } from '../service/backup';
import {
  addContribution,
  createBesPortfolio,
  planContribution,
  setStateBalance,
  switchFund,
} from '../service/bes';
import { loadPortfolioData } from '../service/load';
import { createPortfolio } from '../service/portfolios';
import { addYears, besStatus, besSummary, exitEstimates } from '../view/besView';
import { buildPortfolioView } from '../view/portfolioView';

const NOW = new Date('2026-12-18T15:00:00Z');
const CONTRACT = {
  company: 'Örnek Emeklilik',
  startDate: '2018-06-01',
  birthDate: '1985-03-10',
  monthly: 5000,
  allocation: { AAA: 0.6, BBB: 0.4 },
};

async function setup() {
  const db = openNodeDriver();
  await migrate(db);
  await upsertCloses(db, [
    ['FUND:AAA', '2026-12-10', 0.5],
    ['FUND:BBB', '2026-12-10', 2.0],
    ['FUND:AAA', '2026-12-15', 0.52],
    ['FUND:BBB', '2026-12-15', 2.1],
    ['FUND:AAA', '2026-12-18', 0.55],
    ['FUND:BBB', '2026-12-18', 2.05],
  ]);
  const created = await createBesPortfolio(
    db,
    {
      name: 'BES',
      contract: CONTRACT,
      fundNames: { AAA: 'Örnek Hisse Fonu', BBB: 'Örnek Altın Fonu' },
      opening: { units: { AAA: 100_000, BBB: 10_000 }, paid: 60_000, stateBalance: 12_000 },
      day: '2026-12-10',
    },
    { router: null, now: NOW },
  );
  if (!created.ok) throw new Error(JSON.stringify(created.error));
  return { db, id: created.portfolioId };
}

const viewOf = async (db: ReturnType<typeof openNodeDriver>, id: string) =>
  buildPortfolioView((await loadPortfolioData(db, id, { now: NOW }))!);

describe('BES rules', () => {
  it('counts years from the contract and age from the birth day', () => {
    const s = besStatus({ ...CONTRACT, stateBalances: [] }, '2026-12-18');
    expect(s).toMatchObject({
      tenYears: '2028-06-01',
      age56: '2041-03-10',
      retirement: '2041-03-10',
      stage: 'erken',
      vesting: 0.35,
      taxRate: 0.15,
      nextVesting: { date: '2028-06-01', rate: 0.6 },
    });
    expect(s.yearsIn).toBeCloseTo(8.55, 2);
    expect(s.age).toBeCloseTo(41.77, 1);
  });

  it('steps through the vesting table: 0, %15, %35, %60, %100', () => {
    const c = { ...CONTRACT, stateBalances: [] };
    const at = (d: string) => besStatus(c, d).vesting;
    expect(at('2021-05-31')).toBe(0);
    expect(at('2021-06-01')).toBe(0.15);
    expect(at('2024-06-01')).toBe(0.35);
    expect(at('2028-06-01')).toBe(0.6);
    expect(besStatus(c, '2028-06-01')).toMatchObject({ stage: 'on-yil', taxRate: 0.1 });
    expect(at('2041-03-10')).toBe(1);
    expect(besStatus(c, '2041-03-10')).toMatchObject({
      stage: 'emeklilik',
      taxRate: 0.05,
      nextVesting: null,
    });
    // Over 56 already: full rights come with the 10th year.
    const older = { ...c, birthDate: '1960-01-01', startDate: '2016-01-01' };
    expect(besStatus(older, '2025-12-31')).toMatchObject({ vesting: 0.35, stage: 'erken' });
    expect(besStatus(older, '2026-01-01')).toMatchObject({ vesting: 1, stage: 'emeklilik' });
    // One date, one row: the 10th year is the retirement then, not a second, taxed exit.
    const summary = {
      fundsValue: 1000,
      cash: 0,
      gain: 100,
      state: { balance: 200, received: 150 },
    };
    const keys = exitEstimates(summary as never, older, '2025-06-01').map((e) => e.key);
    expect(keys).toEqual(['bugun', 'emeklilik']);
  });

  it('keeps 29 February as the last day of February', () => {
    expect(addYears('2024-02-29', 1)).toBe('2025-02-28');
    expect(addYears('2024-02-29', 4)).toBe('2028-02-29');
  });
});

describe('BES portfolio', () => {
  it('starts from today’s balance at today’s value, remembering what was paid', async () => {
    const { db, id } = await setup();
    expect((await getPortfolio(db, id))!.bes).toMatchObject({
      startDate: '2018-06-01',
      allocation: { AAA: 0.6, BBB: 0.4 },
      stateBalances: [{ date: '2026-12-10', balance: 12_000 }],
      opening: { day: '2026-12-10', value: 70_000, paid: 60_000 },
    });
    const view = await viewOf(db, id);
    const aaa = view.holdings.find((h) => h.assetId === 'FUND:AAA')!;
    // Bought at that day's price: the portfolio's returns start clean from the opening.
    expect(aaa.costTRY).toBeCloseTo(50_000, 6);
    expect(aaa.market).toBe('fund');
    expect(view.summary.netInvested).toBeCloseTo(70_000, 6);
    // The state contribution is not in the portfolio's value.
    expect(view.holdings).toHaveLength(2);
    // The lifetime figures: 60.000 paid, 10.000 gained before tracking.
    const s = besSummary(view, (await getPortfolio(db, id))!.bes!, '2026-12-10');
    expect(s.paid).toBeCloseTo(60_000, 6);
  });

  it('splits a contribution by the distribution at that day’s prices', async () => {
    const { db, id } = await setup();
    const plan = await planContribution(
      db,
      id,
      { day: '2026-12-15', amount: 5000 },
      { router: null },
    );
    expect(plan.ok && plan.lines).toEqual([
      { code: 'AAA', share: 0.6, amount: 3000, price: 0.52, units: 5769.230769 },
      { code: 'BBB', share: 0.4, amount: 2000, price: 2.1, units: 952.380952 },
    ]);
    expect(
      (
        await addContribution(
          db,
          id,
          { day: '2026-12-15', amount: 5000 },
          { router: null, now: NOW },
        )
      ).ok,
    ).toBe(true);
    await setStateBalance(db, id, '2026-12-15', 13_000);

    const view = await viewOf(db, id);
    const contract = (await getPortfolio(db, id))!.bes!;
    const s = besSummary(view, contract, '2026-12-18');
    const fundsValue = 105_769.230769 * 0.55 + 10_952.380952 * 2.05;
    expect(s.fundsValue).toBeCloseTo(fundsValue, 2);
    expect(s.paid).toBeCloseTo(65_000, 0);
    expect(s.gain).toBeCloseTo(fundsValue - 65_000, 0);
    expect(s.state).toEqual({ balance: 13_000, received: null, lastDate: '2026-12-15' });
    expect(s.total).toBeCloseTo(fundsValue + 13_000, 2);
    expect(s.funds.map((f) => [f.code, f.target])).toEqual([
      ['AAA', 0.6],
      ['BBB', 0.4],
    ]);

    const [today, tenth, retire] = exitEstimates(s, contract, '2026-12-18');
    expect(today).toMatchObject({
      key: 'bugun',
      taxRate: 0.15,
      stateVesting: 0.35,
      stateTax: null,
    });
    expect(today.ownTax).toBeCloseTo(s.gain * 0.15, 6);
    expect(today.stateVested).toBeCloseTo(4550, 6);
    expect(today.net).toBeCloseTo(s.fundsValue + s.cash - s.gain * 0.15 + 4550, 6);
    expect(tenth).toMatchObject({
      key: 'on-yil',
      date: '2028-06-01',
      taxRate: 0.1,
      stateVesting: 0.6,
    });
    expect(retire).toMatchObject({
      key: 'emeklilik',
      date: '2041-03-10',
      taxRate: 0.05,
      stateVesting: 1,
    });
    expect(retire.stateLost).toBe(0);
  });

  it('taxes the state contribution’s gain when what was paid in is known', async () => {
    const { db, id } = await setup();
    const view = await viewOf(db, id);
    const contract = { ...(await getPortfolio(db, id))!.bes!, stateReceived: 10_000 };
    const [today] = exitEstimates(besSummary(view, contract, '2026-12-18'), contract, '2026-12-18');
    // (12.000 − 10.000) × %35 vested × %15.
    expect(today.stateTax).toBeCloseTo(2000 * 0.35 * 0.15, 6);
  });

  it('switches funds and counts the year’s changes', async () => {
    const { db, id } = await setup();
    const r = await switchFund(
      db,
      id,
      { day: '2026-12-18', from: 'AAA', to: 'BBB', units: 10_000 },
      { router: null, now: NOW },
    );
    expect(r.ok && r.boughtUnits).toBeCloseTo(5500 / 2.05, 5);
    const view = await viewOf(db, id);
    const s = besSummary(view, (await getPortfolio(db, id))!.bes!, '2026-12-18');
    expect(s.switchesThisYear).toBe(1);
    expect(view.holdings.find((h) => h.assetId === 'FUND:AAA')!.quantity).toBeCloseTo(90_000, 6);
  });

  it('creates nothing when a fund has no price, and refuses ordinary portfolios', async () => {
    const db = openNodeDriver();
    await migrate(db);
    const r = await createBesPortfolio(
      db,
      {
        name: 'BES',
        contract: { ...CONTRACT, allocation: { CCC: 1 } },
        opening: { units: { CCC: 10 }, paid: 100 },
        day: '2026-12-10',
      },
      { router: null, now: NOW },
    );
    expect(r).toEqual({ ok: false, error: { code: 'NO_PRICE', funds: ['CCC'] } });
    expect((await db.all('SELECT * FROM portfolio')).length).toBe(0);
    const plain = await createPortfolio(db, 'Ana', { now: NOW });
    const c = await addContribution(
      db,
      plain.ok ? plain.portfolio!.id : '',
      { day: '2026-12-10', amount: 100 },
      { router: null, now: NOW },
    );
    expect(c).toEqual({ ok: false, error: { code: 'NOT_BES' } });
  });

  it('keeps the contract and the state balances through a backup', async () => {
    const { db, id } = await setup();
    await setStateBalance(db, id, '2026-12-15', 13_000);
    const text = JSON.stringify(await exportBackup(db, { now: NOW }));
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    const fresh = openNodeDriver();
    await migrate(fresh);
    if (parsed.ok) await importBackup(fresh, parsed.backup, { now: NOW });
    expect((await getPortfolio(fresh, id))!.bes).toMatchObject({
      stateBalances: [
        { date: '2026-12-10', balance: 12_000 },
        { date: '2026-12-15', balance: 13_000 },
      ],
      opening: { value: 70_000, paid: 60_000 },
    });
    // A broken contract is refused.
    const broken = JSON.parse(text);
    broken.portfolios[0].bes.startDate = 'dün';
    expect(parseBackup(JSON.stringify(broken))).toMatchObject({ ok: false, error: 'MALFORMED' });
  });
});
