import type { Asset, CustomTerms } from '@/domain';

/** 'user': the person's own records. 'demo': the example portfolio with fictional prices. */
export type PortfolioKind = 'user' | 'demo';

export interface Portfolio {
  id: string;
  name: string;
  kind: PortfolioKind;
  color?: string;
  sortOrder: number;
  /** Demo portfolios: the last day of their generated prices (yyyy-mm-dd). */
  demoEnd?: string;
  /** First day whose cached daily value must be recomputed; null when the cache is current. */
  seriesDirtyFrom: string | null;
  createdAt: string;
  /** A private pension (BES) contract: the portfolio holds its pension funds. */
  bes?: BesContract;
}

/** Bireysel emeklilik sözleşmesi (docs/02-HESAPLAMA-MOTORU.md §17). */
export interface BesContract {
  /** Pension company (free text, e.g. "Anadolu Hayat"). */
  company?: string;
  /** Contract start (yürürlük) day: the 3 / 6 / 10 year rights count from here. */
  startDate: string;
  /** Birth day: retirement needs 56 years of age as well as 10 years in the system. */
  birthDate: string;
  /** Monthly contribution, TL. */
  monthly?: number;
  /** Fund distribution: fund code → share (adds up to 1). */
  allocation: Record<string, number>;
  /** State contribution balance as read from the company or e-Devlet, by day. */
  stateBalances: { date: string; balance: number }[];
  /** State contribution paid in so far (without returns), if known: its gain is taxed. */
  stateReceived?: number;
  /**
   * Tracking began with the balance of an older contract: the funds were recorded at that
   * day's value (so returns start clean) and `paid` is what had been contributed until then.
   */
  opening?: { day: string; value: number; paid: number };
}

export interface StoredAsset extends Asset {
  /** Symbol at the price source (e.g. THYAO.IS); empty for demo assets. */
  providerSymbol?: string;
  /** How a CUSTOM holding (deposit, bill, bond) is priced (domain/customAssets.ts). */
  terms?: CustomTerms;
}

/** Daily closes per asset: { assetId: { 'yyyy-mm-dd': close } }. */
export type CloseHistory = Record<string, Record<string, number>>;
