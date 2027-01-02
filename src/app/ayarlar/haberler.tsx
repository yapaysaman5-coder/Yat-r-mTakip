import { View } from 'react-native';

import { NEWS_NOTE } from '@/components/news/NewsList';
import { FOREIGN_SOURCES, NEWS_SOURCE_NAME, NEWS_SOURCES } from '@/data/news/feeds';
import { useNewsStore } from '@/state/news';
import { useSettings } from '@/state/settings';
import { space } from '@/theme/tokens';
import { Card, ListRow, Screen, SectionHeader, StackHeader, Text, Toggle } from '@/ui';
import { formatRelativeDay } from '@/utils/format';

/** Ayarlar › Haberler: whether to look for news, which sources, routine filings. */
export default function NewsSettingsScreen() {
  const enabled = useSettings((s) => s.newsEnabled);
  const setEnabled = useSettings((s) => s.setNewsEnabled);
  const disabled = useSettings((s) => s.newsDisabled);
  const toggleSource = useSettings((s) => s.toggleNewsSource);
  const routine = useSettings((s) => s.newsRoutine);
  const setRoutine = useSettings((s) => s.setNewsRoutine);
  const foreign = useSettings((s) => s.newsForeign);
  const setForeign = useSettings((s) => s.setNewsForeign);
  const lastScan = useNewsStore((s) => s.lastScan);
  const failed = useNewsStore((s) => s.failed);

  return (
    <Screen header={<StackHeader title="Haberler" />}>
      <Card padding={0} style={{ paddingHorizontal: space.lg }}>
        <ListRow
          title="Portföy haberleri"
          subtitle="Varlıklarınla ilgili başlıkları ana ekranda göster"
          trailing={
            <Toggle
              value={enabled}
              onValueChange={setEnabled}
              accessibilityLabel="Portföy haberleri"
            />
          }
        />
        <ListRow
          title="Rutin KAP bildirimleri"
          subtitle="Haftalık rapor, repo sözleşmesi, portföy dağılım raporu gibi her gün gelenler"
          trailing={
            <Toggle
              value={routine}
              onValueChange={setRoutine}
              accessibilityLabel="Rutin KAP bildirimleri"
            />
          }
        />
        <ListRow
          title="İngilizce haberler"
          subtitle="Yahoo Finance, CoinDesk, Cointelegraph ve Decrypt başlıkları, çevrilmeden"
          trailing={
            <Toggle
              value={foreign}
              onValueChange={setForeign}
              accessibilityLabel="İngilizce haberler"
            />
          }
        />
      </Card>

      <View style={{ gap: space.sm }}>
        <SectionHeader title="KAYNAKLAR" style={{ paddingHorizontal: space.xs }} />
        <Card padding={0} style={{ paddingHorizontal: space.lg }}>
          {NEWS_SOURCES.filter((s) => foreign || !FOREIGN_SOURCES.includes(s.id)).map((s) => {
            const fail = failed.find((f) => f.source === s.id);
            return (
              <ListRow
                key={s.id}
                title={NEWS_SOURCE_NAME[s.id]}
                subtitle={fail ? `${s.what} · son taramada okunamadı` : s.what}
                trailing={
                  <Toggle
                    value={enabled && !disabled.includes(s.id)}
                    onValueChange={() => toggleSource(s.id)}
                    accessibilityLabel={NEWS_SOURCE_NAME[s.id]}
                  />
                }
              />
            );
          })}
        </Card>
      </View>

      <View style={{ gap: space.sm, paddingHorizontal: space.xs, paddingBottom: space.lg }}>
        <Text variant="subhead">Nasıl çalışır?</Text>
        <Text variant="footnote" tone="secondary">
          Telefon kaynakları kendisi okur: uygulama açıldığında, ekrana geri dönüldüğünde ve açık
          kaldıkça üç saatte bir. Araya sunucu girmez, hiçbir bilgin gönderilmez; yalnızca başlık,
          kaynak, saat ve bağlantı saklanır. Habere dokununca kaynağında açılır.
        </Text>
        <Text variant="footnote" tone="secondary">
          KAP bildirimleri hisse ve fon koduyla kesin eşleşir. Haber sitelerinde varlık sembolüyle,
          adıyla ve bilinen kısa adıyla aranır (THYAO, Türk Hava Yolları, THY). Başka anlamı olan
          kısa semboller (ONE, SOL gibi) yalnız uygun kaynakta ya da adıyla birlikte geçince
          sayılır.
        </Text>
        {lastScan ? (
          <Text variant="caption" tone="tertiary">
            Son tarama: {formatRelativeDay(lastScan)}
          </Text>
        ) : null}
        <Text variant="caption" tone="tertiary">
          {NEWS_NOTE}
        </Text>
      </View>
    </Screen>
  );
}
