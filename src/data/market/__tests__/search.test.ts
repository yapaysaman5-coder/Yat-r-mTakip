import { describe, expect, it } from '@jest/globals';

import { searchInstruments } from '../search';

const ids = (q: string) => searchInstruments(q).map((r) => r.id);
const invented = (q: string) => searchInstruments(q).filter((r) => r.unverified);

describe('symbol search', () => {
  it.each([
    ['işbank', 'BIST:ISCTR'],
    ['erdemir', 'BIST:EREGL'],
    ['thy', 'BIST:THYAO'],
    ['facebook', 'US:META'],
    ['bist100', 'INDEX:XU100'],
    ['usdtry', 'FX:USDTRY'],
  ])('finds "%s" by the name people use', (query, id) => {
    expect(ids(query)[0]).toBe(id);
  });

  it('does not offer made-up tickers for a name it knows', () => {
    for (const q of ['thy', 'apple', 'altin']) expect(invented(q)).toEqual([]);
  });

  it('still offers a ticker that is not in the lists', () => {
    expect(invented('ZZQX').map((r) => r.symbol)).toEqual(['ZZQX', 'ZZQX', 'ZZQX']);
  });
});
