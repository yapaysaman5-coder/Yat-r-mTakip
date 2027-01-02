import { useSettings } from '@/state/settings';
import { amountFormats } from '@/utils/format';

export type Formats = ReturnType<typeof amountFormats>;

/** The formatters for personal figures, following privacy mode (see `amountFormats`). */
export function useAmounts() {
  return amountFormats(useSettings((s) => s.privacyMode));
}
