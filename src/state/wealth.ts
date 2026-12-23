import { create } from 'zustand';

import { getDatabase } from '@/data/database';
import { newId } from '@/data/ids';
import { deleteWealth, loadWealth, saveWealth, type WealthItem } from '@/data/repo/wealth';
import { netWorth, type NetWorth } from '@/data/service/wealth';
import { trDay } from '@/domain';

import { currentEngine } from './portfolio';

export type WealthInput = Pick<WealthItem, 'kind' | 'name' | 'value' | 'currency' | 'note'> & {
  id?: string;
};

/**
 * Toplam servet (docs/01 §6.25): the other wealth and debts, and the net worth with every own
 * portfolio. The net worth is worked out again whenever the items or the portfolios change.
 */
interface WealthState {
  items: WealthItem[];
  net: NetWorth | null;
  loaded: boolean;
  reload: () => Promise<void>;
  save: (input: WealthInput) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

let running: Promise<void> | null = null;

export const useWealth = create<WealthState>((set, get) => ({
  items: [],
  net: null,
  loaded: false,

  reload: async () => {
    // One at a time; a reload asked for meanwhile runs after it.
    const go = async () => {
      const db = await getDatabase();
      const items = await loadWealth(db);
      const net =
        items.length > 0
          ? await netWorth(db, { today: trDay(new Date()), engine: currentEngine() })
          : null;
      set({ items, net, loaded: true });
    };
    running = (running ?? Promise.resolve()).then(go, go);
    await running;
  },

  save: async (input) => {
    const db = await getDatabase();
    const now = new Date().toISOString();
    const old = input.id ? get().items.find((w) => w.id === input.id) : undefined;
    const item: WealthItem = {
      id: old?.id ?? newId('w'),
      kind: input.kind,
      name: input.name.trim(),
      value: input.value,
      currency: input.currency,
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      sortOrder: old?.sortOrder ?? get().items.length,
      // The date shown as "güncellendi": only when the value itself changes.
      updatedAt:
        old && old.value === input.value && old.currency === input.currency ? old.updatedAt : now,
      createdAt: old?.createdAt ?? now,
    };
    await saveWealth(db, item);
    await get().reload();
  },

  remove: async (id) => {
    await deleteWealth(await getDatabase(), id);
    await get().reload();
  },
}));
