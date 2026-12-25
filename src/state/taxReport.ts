import { useEffect, useMemo, useState } from 'react';

import { getDatabase } from '@/data/database';
import { usesMockPrices } from '@/data/market';
import { createHttp } from '@/data/market/http';
import { MarketError, type Http } from '@/data/market/types';
import {
  loadNewerPpi,
  loadOfficialRates,
  loadTaxRecords,
  type OfficialRate,
  type TaxRecords,
} from '@/data/service/tax';
import {
  buildTaxReport,
  defaultTaxYear,
  foreignIncomeYears,
  PPI_BUILT_IN_UNTIL,
  previousMonth,
  taxRateDays,
  trDay,
  type Currency,
  type TaxInput,
  type TaxReport,
} from '@/domain';
import { kvStorage } from '@/lib/storage';
import { useNow } from '@/lib/useNow';

import { usePortfolioView } from './portfolio';

/** Loads what the tax report needs: own records, official rates, newer index months. */

const noRate = () => null;

/** Web preview: browsers cannot reach the Central Bank, so these rates are made up. */
const previewHttp: Http = async (url) => {
  const m = /(\d{2})(\d{2})(\d{4})\.xml$/.exec(url);
  if (!m) throw new MarketError('network', 'önizleme');
  const day = `${m[3]}-${m[2]}-${m[1]}`;
  if ([0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay())) {
    throw new MarketError('not_found', '404', 404);
  }
  const usd = 35 + ((Date.parse(day) - Date.parse('2025-01-01')) / 86_400_000) * 0.022;
  const currency = (code: string, rate: number) =>
    `<Currency Kod="${code}"><ForexBuying>${rate.toFixed(4)}</ForexBuying></Currency>`;
  return currency('USD', usd) + currency('EUR', usd * 1.08);
};

const memory = new Map<string, string>();
const previewStorage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
};

interface Loaded {
  key: string;
  rates: Map<string, OfficialRate>;
  failed: string[];
  newerPpi: Record<string, number>;
}

export function useTaxReport(pickedYear: number | null) {
  const view = usePortfolioView();
  const [records, setRecords] = useState<TaxRecords | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      const r = await loadTaxRecords(await getDatabase());
      if (alive) setRecords(r);
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [view.data.txns]);

  const currencyOf = useMemo(
    () =>
      (assetId: string): Currency | null => {
        const a = records?.assets.get(assetId);
        return a?.market === 'US' ? a.currency : null;
      },
    [records],
  );
  const years = useMemo(
    () => (records ? foreignIncomeYears(records.portfolios, currencyOf) : []),
    [records, currencyOf],
  );
  const today = trDay(useNow(60 * 60_000));
  const year = pickedYear ?? defaultTaxYear(years, today);

  const input = useMemo<TaxInput | null>(
    () => (records ? { year, portfolios: records.portfolios, currencyOf, rate: noRate } : null),
    [records, year, currencyOf],
  );
  const days = useMemo(
    () => (input ? [...new Set(taxRateDays(input).map((d) => d.day))] : []),
    [input],
  );
  // A sale after the built-in months needs the Central Bank's producer price page.
  const needsPpi = useMemo(
    () =>
      !!input &&
      buildTaxReport(input).sales.some(
        (s) => previousMonth(s.sellDay.slice(0, 7)) > PPI_BUILT_IN_UNTIL,
      ),
    [input],
  );
  const key = `${days.join(',')}|${needsPpi}`;

  useEffect(() => {
    let alive = true;
    const preview = usesMockPrices();
    const http = preview ? previewHttp : createHttp();
    (async () => {
      const r = await loadOfficialRates(days, {
        http,
        storage: preview ? previewStorage : kvStorage,
        today: trDay(Date.now()),
        onProgress: (done, total) => {
          if (alive) setProgress({ done, total });
        },
      });
      const newerPpi = needsPpi ? await loadNewerPpi(http).catch(() => ({})) : {};
      if (alive) {
        setLoaded({ key, rates: r.rates, failed: r.failed, newerPpi });
        setProgress(null);
      }
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
    // `key` stands for `days` and `needsPpi`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  const ready = loaded?.key === key ? loaded : null;
  const report: TaxReport | null = useMemo(
    () =>
      input && ready
        ? buildTaxReport({
            ...input,
            rate: (day, currency) => ready.rates.get(day)?.[currency as 'USD' | 'EUR'] ?? null,
            newerPpi: ready.newerPpi,
          })
        : null,
    [input, ready],
  );

  return {
    today,
    records,
    years,
    year,
    report,
    failed: ready?.failed ?? [],
    progress,
    preview: usesMockPrices(),
    retry: () => {
      setLoaded(null);
      setAttempt((a) => a + 1);
    },
  };
}
