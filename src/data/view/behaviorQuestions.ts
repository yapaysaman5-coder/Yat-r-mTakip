import { formatMoney, formatNumber } from '@/utils/format';

import type { Activity, AfterSaleSummary, BehaviorGap, Disposition } from './behaviorView';

/**
 * Davranış Aynası as four plain questions (docs/01-PROJE-DOKUMANI.md §6.12): each measurement
 * of behaviorView, said in a few words. Measurements, not advice.
 */

export type QuestionKey = 'disposition' | 'afterSales' | 'timing' | 'activity';

/** good / watch colour the row's dot; none: nothing to measure yet. */
export type QuestionTone = 'good' | 'watch' | 'neutral' | 'none';

export interface BehaviorQuestion {
  key: QuestionKey;
  question: string;
  /** null: not enough data yet. */
  answer: string | null;
  tone: QuestionTone;
}

export interface BehaviorFacts {
  disposition: Disposition;
  afterSales: AfterSaleSummary;
  gap: BehaviorGap;
  activity: Activity;
}

/** Below this the timing of money in and out is not worth a number. */
export const SMALL_GAP = 0.005;

type Answer = [answer: string | null, tone: QuestionTone];
const UNMEASURED: Answer = [null, 'none'];

const lira = (v: number) => formatMoney(v, { decimals: 0 });

function soldEarly(d: Disposition): Answer {
  if (!d.enough || d.difference === null) return UNMEASURED;
  if (d.difference <= 0) return ['Hayır', 'good'];
  // Two standard errors: anything less can easily be chance.
  return (d.t ?? 0) >= 2 ? ['Evet', 'watch'] : ['Belli değil, şans da olabilir', 'neutral'];
}

function sinceSold(s: AfterSaleSummary, hidden: boolean): Answer {
  if (s.sales.length === 0) return UNMEASURED;
  const diff = s.heldDifference;
  if (Math.abs(diff) < 1) return ['Bugün aynı değerde', 'neutral'];
  if (diff > 0) {
    return [hidden ? 'Bugün daha ederdi' : `Bugün ${lira(diff)} daha ederdi`, 'watch'];
  }
  return [hidden ? 'Satışın parayı korudu' : `Satışın ${lira(-diff)} korudu`, 'good'];
}

function timing({ gap }: BehaviorGap): Answer {
  if (gap === null) return UNMEASURED;
  if (Math.abs(gap) < SMALL_GAP) return ['Pek fark etmedi', 'neutral'];
  const points = formatNumber(gap * 100, { minDecimals: 1, maxDecimals: 1, sign: 'always' });
  return gap > 0 ? [`Evet, ${points} puan`, 'good'] : [`Hayır, ${points} puan`, 'watch'];
}

const LEVEL = {
  düşük: ['Az', 'good'],
  orta: ['Orta', 'neutral'],
  yüksek: ['Çok', 'watch'],
} as const;

function howMuch(a: Activity, hidden: boolean): Answer {
  if (a.trades === 0 || a.level === null) return UNMEASURED;
  const [word, tone] = LEVEL[a.level];
  const costs = a.commissions + a.accountFees;
  return [hidden || costs <= 0 ? word : `${word} · ${lira(costs)} masraf`, tone];
}

export function behaviorQuestions(
  facts: BehaviorFacts,
  { hidden }: { hidden: boolean },
): BehaviorQuestion[] {
  const row = (key: QuestionKey, question: string, [answer, tone]: Answer): BehaviorQuestion => ({
    key,
    question,
    answer,
    tone,
  });
  return [
    row('disposition', 'Kârı erken mi satıyorsun?', soldEarly(facts.disposition)),
    row('afterSales', 'Sattıkların sonra ne yaptı?', sinceSold(facts.afterSales, hidden)),
    row('timing', 'Zamanlaman işe yaradı mı?', timing(facts.gap)),
    row('activity', 'Çok mu işlem yapıyorsun?', howMuch(facts.activity, hidden)),
  ];
}
