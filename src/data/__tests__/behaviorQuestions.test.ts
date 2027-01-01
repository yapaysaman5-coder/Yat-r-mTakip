import { describe, expect, it } from '@jest/globals';

import { behaviorQuestions, type BehaviorFacts } from '../view/behaviorQuestions';
import type { Activity, AfterSaleSummary, BehaviorGap, Disposition } from '../view/behaviorView';

const disposition = (d: Partial<Disposition>) =>
  ({ saleDays: 8, difference: 0, t: 0, enough: true, ...d }) as Disposition;
const sales = (count: number, heldDifference = 0) =>
  ({ sales: Array.from({ length: count }), heldDifference }) as unknown as AfterSaleSummary;
const gap = (g: number | null) => ({ gap: g }) as BehaviorGap;
const activity = (a: Partial<Activity>) =>
  ({ trades: 10, level: 'orta', commissions: 300, accountFees: 10, ...a }) as Activity;

const FACTS: BehaviorFacts = {
  disposition: disposition({ difference: -0.1 }),
  afterSales: sales(3, 4200),
  gap: gap(0.018),
  activity: activity({}),
};
const answers = (f: Partial<BehaviorFacts>, hidden = false) =>
  Object.fromEntries(
    behaviorQuestions({ ...FACTS, ...f }, { hidden }).map((q) => [q.key, [q.answer, q.tone]]),
  );

describe('the four behaviour questions', () => {
  it('asks four plain questions, in a fixed order', () => {
    expect(behaviorQuestions(FACTS, { hidden: false }).map((q) => q.question)).toEqual([
      'Kârı erken mi satıyorsun?',
      'Sattıkların sonra ne yaptı?',
      'Zamanlaman işe yaradı mı?',
      'Çok mu işlem yapıyorsun?',
    ]);
  });

  it('answers each in a few words', () => {
    expect(answers({})).toEqual({
      disposition: ['Hayır', 'good'],
      afterSales: ['Bugün ₺4.200 daha ederdi', 'watch'],
      timing: ['Evet, +1,8 puan', 'good'],
      activity: ['Orta · ₺310 masraf', 'neutral'],
    });
  });

  it('says yes to selling winners early only when the difference is beyond chance', () => {
    expect(answers({ disposition: disposition({ difference: 0.2, t: 2.4 }) }).disposition).toEqual([
      'Evet',
      'watch',
    ]);
    expect(answers({ disposition: disposition({ difference: 0.05, t: 0.8 }) }).disposition).toEqual(
      ['Belli değil, şans da olabilir', 'neutral'],
    );
  });

  it('reads both directions of the other answers', () => {
    expect(answers({ afterSales: sales(2, -900) }).afterSales).toEqual([
      'Satışın ₺900 korudu',
      'good',
    ]);
    expect(answers({ afterSales: sales(2, 0.4) }).afterSales).toEqual([
      'Bugün aynı değerde',
      'neutral',
    ]);
    expect(answers({ gap: gap(-0.02) }).timing).toEqual(['Hayır, -2,0 puan', 'watch']);
    expect(answers({ gap: gap(0.001) }).timing).toEqual(['Pek fark etmedi', 'neutral']);
    expect(answers({ activity: activity({ level: 'yüksek' }) }).activity).toEqual([
      'Çok · ₺310 masraf',
      'watch',
    ]);
    expect(
      answers({ activity: activity({ level: 'düşük', commissions: 0, accountFees: 0 }) }).activity,
    ).toEqual(['Az', 'good']);
  });

  it('says so when there is not enough to measure', () => {
    expect(
      answers({
        disposition: disposition({ enough: false }),
        afterSales: sales(0),
        gap: gap(null),
        activity: activity({ trades: 0, level: null }),
      }),
    ).toEqual({
      disposition: [null, 'none'],
      afterSales: [null, 'none'],
      timing: [null, 'none'],
      activity: [null, 'none'],
    });
  });

  it('keeps amounts out of the answers while they are hidden', () => {
    const a = answers({}, true);
    expect(a.afterSales).toEqual(['Bugün daha ederdi', 'watch']);
    expect(a.activity).toEqual(['Orta', 'neutral']);
    expect(answers({ afterSales: sales(2, -900) }, true).afterSales).toEqual([
      'Satışın parayı korudu',
      'good',
    ]);
  });
});
