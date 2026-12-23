import { Archive } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { usesMockPrices } from '@/data/market';
import { backupReminder, shareBackup, snoozeBackupReminder } from '@/state/backup';
import { usePortfolioStore } from '@/state/portfolio';
import { useSettings } from '@/state/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import { Button, Card, IconWell, Text, toast } from '@/ui';
import { formatDate } from '@/utils/format';

/**
 * Portföy: once a month, a reminder to keep a backup outside the phone (docs/01 §6.21). The
 * weekly file stays on the phone; a lost or broken phone takes it along.
 */
export function BackupReminder() {
  const { colors } = useTheme();
  const portfolios = usePortfolioStore((s) => s.portfolios);
  const externalAt = useSettings((s) => s.externalBackupAt);
  const remindAfter = useSettings((s) => s.backupRemindAfter);
  const [due, setDue] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (usesMockPrices()) return;
    let alive = true;
    backupReminder()
      .then((d) => {
        if (alive) setDue(d);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [portfolios, externalAt, remindAfter]);

  if (!due) return null;

  const backUp = async () => {
    setBusy(true);
    try {
      await shareBackup();
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : String(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <IconWell background={colors.accent2Soft} size={40}>
          <Archive size={19} color={colors.accent2} strokeWidth={2.4} />
        </IconWell>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="callout">Yedeğini telefon dışına al</Text>
          <Text variant="caption" tone="secondary">
            {externalAt
              ? `Son dışa aktarım: ${formatDate(externalAt)}.`
              : 'Henüz telefon dışında yedeğin yok.'}{' '}
            Telefon kaybolursa ya da bozulursa kayıtların Drive’da veya e-postanda kalır.
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button label="Yedekle" size="sm" onPress={backUp} disabled={busy} />
        <Button
          label="Bir ay sonra"
          size="sm"
          variant="ghost"
          onPress={() => {
            snoozeBackupReminder();
            setDue(false);
          }}
        />
      </View>
    </Card>
  );
}
