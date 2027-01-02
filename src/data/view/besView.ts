import type { BesContract } from '../types';
import type { PortfolioView } from './portfolioView';

/**
 * BES hesapları (docs/02-HESAPLAMA-MOTORU.md §17). Rules as in force in December 2026:
 * - State contribution: %20 of contributions from 1 January 2026 (Presidential decision,
 *   Resmî Gazete 7 January 2026; %30 before).
 * - Vesting of the state contribution: 3–6 years %15, 6–10 years %35, 10 years and more %60,
 *   10 years and age 56 together %100.
 * - Withholding tax on the gain when leaving: under 10 years %15, 10 years but not 56 %10,
 *   retirement (10 years and 56), death or disability %5.
 * - Fund distribution may be changed 12 times a year.
 */
export const BES_RULES = {
  stateRate: 0.2,
  stateRateFrom: '2026-01-01',
  previousStateRate: 0.3,
  vesting: [
    { years: 3, rate: 0.15 },
    { years: 6, rate: 0.35 },
    { years: 10, rate: 0.6 },
  ],
  retirementAge: 56,
  tax: { early: 0.15, tenYears: 0.1, retirement: 0.05 },
  switchesPerYear: 12,
} as const;

/** The same day `n` years later (29 February → 28 February). */
export function addYears(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y + n, m, 0)).getUTCDate();
  return `${y + n}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

const yearsBetween = (a: string, b: string) =>
  (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / (365.2425 * 86_400_000);

export type BesStage = 'erken' | 'on-yil' | 'emeklilik';

export interface BesStatus {
  /** Years in the contract (fractional). */
  yearsIn: number;
  age: number;
  tenYears: string;
  age56: string;
  /** The later of the two: the day the person can retire from the system. */
  retirement: string;
  stage: BesStage;
  /** Share of the state contribution the person would take when leaving today. */
  vesting: number;
  nextVesting: { date: string; rate: number } | null;
  taxRate: number;
}

export function besStatus(contract: BesContract, today: string): BesStatus {
  const tenYears = addYears(contract.startDate, 10);
  const age56 = addYears(contract.birthDate, BES_RULES.retirementAge);
  const retirement = tenYears > age56 ? tenYears : age56;
  const stage: BesStage =
    today >= retirement ? 'emeklilik' : today >= tenYears ? 'on-yil' : 'erken';
  const vestingAt = (day: string) => {
    if (day >= retirement) return 1;
    let rate = 0;
    for (const v of BES_RULES.vesting) {
      if (day >= addYears(contract.startDate, v.years)) rate = v.rate;
    }
    return rate;
  };
  const milestones = [
    ...BES_RULES.vesting.map((v) => addYears(contract.startDate, v.years)),
    retirement,
  ]
    .filter((d) => d > today)
    .sort();
  const next = milestones.find((d) => vestingAt(d) > vestingAt(today));
  return {
    yearsIn: Math.max(0, yearsBetween(contract.startDate, today)),
    age: Math.max(0, yearsBetween(contract.birthDate, today)),
    tenYears,
    age56,
    retirement,
    stage,
    vesting: vestingAt(today),
    nextVesting: next ? { date: next, rate: vestingAt(next) } : null,
    taxRate:
      stage === 'emeklilik'
        ? BES_RULES.tax.retirement
        : stage === 'on-yil'
          ? BES_RULES.tax.tenYears
          : BES_RULES.tax.early,
  };
}

export interface BesFund {
  assetId: string;
  code: string;
  name: string;
  units: number;
  price: number;
  value: number;
  /** Share of the fund savings (state contribution not included). */
  weight: number;
  /** Share in the contract's distribution. */
  target: number;
  gain: number;
}

export interface BesSummary {
  /** Savings in the person's own funds, and cash not yet invested. */
  fundsValue: number;
  cash: number;
  /** Contributions paid (money in − money out). */
  paid: number;
  /** Gain on the own savings. */
  gain: number;
  gainRatio: number | null;
  state: { balance: number; received: number | null; lastDate: string | null };
  total: number;
  funds: BesFund[];
  /** Fund distribution changes this calendar year (days with a fund sold). */
  switchesThisYear: number;
}

export function besSummary(view: PortfolioView, contract: BesContract, today: string): BesSummary {
  const own = view.holdings;
  const fundsValue = own.reduce((s, h) => s + h.valueTRY, 0);
  const cash = Math.max(0, view.summary.cash);
  // Money in since tracking began, less the opening value, plus what was paid before it.
  const paid =
    view.summary.netInvested - (contract.opening?.value ?? 0) + (contract.opening?.paid ?? 0);
  const gain = fundsValue + cash - paid;
  const year = today.slice(0, 4);
  const switchDays = new Set(
    view.data.txns
      .filter(
        (t) =>
          t.type === 'SELL' &&
          !t.isAuto &&
          t.assetId?.startsWith('FUND:') &&
          t.ts.slice(0, 4) === year,
      )
      .map((t) => t.ts.slice(0, 10)),
  );
  const last = contract.stateBalances[contract.stateBalances.length - 1];
  return {
    fundsValue,
    cash,
    paid,
    gain,
    gainRatio: paid > 0 ? gain / paid : null,
    state: {
      balance: last?.balance ?? 0,
      received: contract.stateReceived ?? null,
      lastDate: last?.date ?? null,
    },
    total: fundsValue + cash + (last?.balance ?? 0),
    funds: own
      .map((h) => ({
        assetId: h.assetId,
        code: h.symbol,
        name: h.name,
        units: h.quantity,
        price: h.price,
        value: h.valueTRY,
        weight: fundsValue > 0 ? h.valueTRY / fundsValue : 0,
        target: contract.allocation[h.symbol] ?? 0,
        gain: h.valueTRY - h.costTRY,
      }))
      .sort((a, b) => b.value - a.value),
    switchesThisYear: switchDays.size,
  };
}

export interface ExitEstimate {
  key: 'bugun' | 'on-yil' | 'emeklilik';
  label: string;
  date: string;
  /** Own savings and the gain the tax is taken from. */
  own: number;
  ownGain: number;
  taxRate: number;
  ownTax: number;
  stateVesting: number;
  stateVested: number;
  /** Tax on the vested state contribution's gain (null when what was paid in is unknown). */
  stateTax: number | null;
  /** State contribution that would be left behind. */
  stateLost: number;
  net: number;
}

/**
 * What leaving would pay, at today's values, today, after the 10th year and at retirement.
 * Estimates: the company's own calculation (and its exit fees) decides.
 */
export function exitEstimates(summary: BesSummary, contract: BesContract, today: string) {
  const now = besStatus(contract, today);
  const scenario = (key: ExitEstimate['key'], label: string, date: string): ExitEstimate => {
    const s = besStatus(contract, date);
    const own = summary.fundsValue + summary.cash;
    const ownGain = Math.max(0, summary.gain);
    const ownTax = ownGain * s.taxRate;
    const stateVested = summary.state.balance * s.vesting;
    const stateGain =
      summary.state.received !== null
        ? Math.max(0, summary.state.balance - summary.state.received) * s.vesting
        : null;
    const stateTax = stateGain !== null ? stateGain * s.taxRate : null;
    return {
      key,
      label,
      date,
      own,
      ownGain,
      taxRate: s.taxRate,
      ownTax,
      stateVesting: s.vesting,
      stateVested,
      stateTax,
      stateLost: summary.state.balance - stateVested,
      net: own - ownTax + stateVested - (stateTax ?? 0),
    };
  };
  const out: ExitEstimate[] = [scenario('bugun', 'Bugün çıksam', today)];
  // Someone 56 before the 10th year retires on that day: one exit, not two.
  if (now.stage === 'erken' && now.tenYears < now.retirement)
    out.push(scenario('on-yil', '10. yıl dolunca', now.tenYears));
  if (now.stage !== 'emeklilik') out.push(scenario('emeklilik', 'Emeklilikte', now.retirement));
  return out;
}
