import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { loadFundCatalog, loadFundRank } from '@/data/market';
import type { FundInfo } from '@/data/market/providers/tefas';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Card, SectionHeader, Text } from '@/ui';
import { formatPercent } from '@/utils/format';

const PERIODS: [keyof FundInfo['returns'], string][] = [
  ['m1', '1 ay'],
  ['m3', '3 ay'],
  ['m6', '6 ay'],
  ['ytd', 'Yılbaşı'],
  ['y1', '1 yıl'],
  ['y3', '3 yıl'],
  ['y5', '5 yıl'],
];

/** Varlık sayfası: a TEFAS fund's type, category, risk value, returns and category rank. */
export function FundCard({ code }: { code: string }) {
  const { colors } = useTheme();
  const [fund, setFund] = useState<FundInfo | null | 'none'>(null);
  const [rank, setRank] = useState<{ place: number; of: number } | null>(null);
  useEffect(() => {
    let alive = true;
    loadFundCatalog()
      .then((c) => alive && setFund(c.funds.find((f) => f.code === code) ?? 'none'))
      .catch(() => alive && setFund('none'));
    loadFundRank(code)
      .then((r) => alive && setRank(r))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [code]);
  if (fund === null || fund === 'none') return null;
  const tone = (r: number | null) => (r === null ? 'tertiary' : r >= 0 ? 'up' : 'down');
  return (
    <Card style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <SectionHeader title={fund.type === 'EMK' ? 'BES FONU' : 'YATIRIM FONU'} />
        <Text variant="caption" tone="tertiary">
          TEFAS
        </Text>
      </View>
      <Text variant="footnote" tone="secondary">
        {fund.name}
      </Text>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Info label="Kategori" value={fund.category || '—'} />
        <Info
          label="Kategorideki sırası"
          value={rank ? `${rank.place}. / ${rank.of}` : '—'}
          sub="getiriye göre"
        />
      </View>
      {fund.risk ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text variant="caption" tone="secondary">
              Risk değeri
            </Text>
            <Text variant="numS">{fund.risk} / 7</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {Array.from({ length: 7 }, (_, i) => (
              <View
                key={i}
                style={{
                  flex: 1,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor:
                    i < fund.risk!
                      ? i < 2
                        ? colors.up
                        : i < 5
                          ? colors.warning
                          : colors.down
                      : colors.surfaceAlt,
                }}
              />
            ))}
          </View>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {PERIODS.map(([k, label]) => (
          <View
            key={k}
            style={{
              flexBasis: '23%',
              flexGrow: 1,
              padding: space.sm,
              borderRadius: radius.sm,
              backgroundColor: colors.surfaceAlt,
              gap: 2,
            }}>
            <Text variant="caption" tone="tertiary">
              {label}
            </Text>
            <Text variant="numS" tone={tone(fund.returns[k])}>
              {fund.returns[k] === null
                ? '—'
                : formatPercent(fund.returns[k]!, { decimals: 1, sign: 'always' })}
            </Text>
          </View>
        ))}
      </View>
      <Text variant="caption" tone="tertiary">
        Getiriler TEFAS’ın yayımladığı fon getirileridir (ücretler düşülmüş birim fiyattan). Geçmiş
        getiri gelecek için bir gösterge değildir.
      </Text>
    </Card>
  );
}

function Info({ label, value, sub }: { label: string; value: string; sub?: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        padding: space.md,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceAlt,
        gap: 2,
      }}>
      <Text variant="caption" tone="tertiary">
        {label}
      </Text>
      <Text variant="subhead" numberOfLines={2}>
        {value}
      </Text>
      {sub ? (
        <Text variant="caption" tone="tertiary">
          {sub}
        </Text>
      ) : null}
    </View>
  );
}
