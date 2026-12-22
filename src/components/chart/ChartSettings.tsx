/**
 * Tam ekran grafik › Grafik ayarları: how the crosshair looks (its lines' pattern, thickness
 * and colour, the dot where they cross), with a live preview. Kept for every full-screen chart.
 */
import { Canvas, Circle, DashPathEffect, Line, Path, Skia, vec } from '@shopify/react-native-skia';
import { Check } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';

import {
  CROSS_DOTS,
  CROSS_LINES,
  CROSS_WIDTHS,
  crossPaint,
  DEFAULT_CROSSHAIR,
} from '@/chart/core/crosshair';
import { useSettings } from '@/state/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Button, Chip, PressableScale, Sheet, Text } from '@/ui';

const PREVIEW_H = 112;
/** A made-up price path for the preview (0–1 across, 0–1 up). */
const WAVE = [0.62, 0.55, 0.6, 0.48, 0.4, 0.46, 0.35, 0.3, 0.42, 0.38, 0.5, 0.44, 0.56, 0.52, 0.64];

export function ChartSettingsSheet({
  visible,
  onClose,
  palette,
  lineColor,
}: {
  visible: boolean;
  onClose: () => void;
  /** The drawing colours (the crosshair can take one). */
  palette: readonly string[];
  /** The preview line's colour. */
  lineColor: string;
}) {
  const { colors } = useTheme();
  const prefs = useSettings((s) => s.chartCrosshair) ?? DEFAULT_CROSSHAIR;
  const set = useSettings((s) => s.setChartCrosshair);
  const freeMove = useSettings((s) => s.chartFreeMove) ?? false;
  const setFreeMove = useSettings((s) => s.setChartFreeMove);
  const clearWeights = useSettings((s) => s.clearChartPaneWeights);
  const weights = useSettings((s) => s.chartPaneWeights) ?? {};
  const look = crossPaint(prefs, { auto: colors.textSecondary, palette });
  const [w, setW] = useState(0);

  const pts = WAVE.map((v, i) => ({
    x: (i / (WAVE.length - 1)) * Math.max(1, w - 16) + 8,
    y: 10 + (1 - v) * (PREVIEW_H - 20),
  }));
  const builder = Skia.PathBuilder.Make();
  pts.forEach((p, i) => (i === 0 ? builder.moveTo(p.x, p.y) : builder.lineTo(p.x, p.y)));
  const path = builder.build();
  const at = pts[9];
  const swatches = [-1, ...palette.map((_, i) => i)];

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Grafik ayarları"
      subtitle="Hareket, paneller ve artı imleci">
      <View style={{ gap: space.lg }}>
        <Group title="Grafik hareketi">
          <Chip
            label="Sabit"
            selected={!freeMove}
            onPress={() => setFreeMove(false)}
            accessibilityLabel="Grafik hareketi: sabit, yalnızca sağa sola; dikey ölçek otomatik"
          />
          <Chip
            label="Oynak"
            selected={freeMove}
            onPress={() => setFreeMove(true)}
            accessibilityLabel="Grafik hareketi: oynak, parmakla her yöne"
          />
        </Group>
        <Text variant="footnote" tone="secondary" style={{ marginTop: -space.sm }}>
          {freeMove
            ? 'Oynak: grafiği ve alttaki göstergeleri parmakla sağa sola ve yukarı aşağı taşırsın; her panel ayrı kayar. Grafiğe çift dokunmak hepsini yeniden ortalar.'
            : 'Sabit: parmak yalnızca sağa sola kaydırır; her panel dikeyde kendi verisine oturur.'}
        </Text>
        {Object.keys(weights).length > 0 ? (
          <Button
            label="Panel yüksekliklerini sıfırla"
            variant="secondary"
            fullWidth
            onPress={clearWeights}
          />
        ) : null}
        <Text variant="overline" tone="secondary">
          ARTI İMLECİ
        </Text>
        <View
          onLayout={(e: LayoutChangeEvent) => setW(Math.floor(e.nativeEvent.layout.width))}
          style={{
            height: PREVIEW_H,
            borderRadius: radius.md,
            backgroundColor: colors.bg,
            borderWidth: 1,
            borderColor: colors.border,
            overflow: 'hidden',
          }}
          accessible
          accessibilityRole="image"
          accessibilityLabel="İmlecin önizlemesi">
          {w > 0 ? (
            <Canvas style={{ width: w, height: PREVIEW_H }}>
              <Path path={path} style="stroke" strokeWidth={2} color={lineColor} />
              <Line
                p1={vec(at.x, 0)}
                p2={vec(at.x, PREVIEW_H)}
                color={look.color}
                strokeWidth={look.width}
                strokeCap="round">
                {look.dash ? <DashPathEffect intervals={look.dash} /> : null}
              </Line>
              <Line
                p1={vec(0, at.y)}
                p2={vec(w, at.y)}
                color={look.color}
                strokeWidth={look.width}
                strokeCap="round">
                {look.dash ? <DashPathEffect intervals={look.dash} /> : null}
              </Line>
              {look.dot > 0 ? (
                <>
                  <Circle
                    cx={at.x}
                    cy={at.y}
                    r={look.dot + Math.max(1.5, look.dot * 0.55)}
                    color={colors.bg}
                  />
                  <Circle cx={at.x} cy={at.y} r={look.dot} color={lineColor} />
                </>
              ) : null}
            </Canvas>
          ) : null}
        </View>

        <Group title="Çizgi">
          {CROSS_LINES.map((o) => (
            <Chip
              key={o.key}
              label={o.label}
              selected={prefs.line === o.key}
              onPress={() => set({ line: o.key })}
              accessibilityLabel={`Çizgi: ${o.label}`}
            />
          ))}
        </Group>
        <Group title="Kalınlık">
          {CROSS_WIDTHS.map((o) => (
            <Chip
              key={o.key}
              label={o.label}
              selected={prefs.width === o.key}
              onPress={() => set({ width: o.key })}
              accessibilityLabel={`Kalınlık: ${o.label}`}
            />
          ))}
        </Group>
        <Group title="Kesişim noktası">
          {CROSS_DOTS.map((o) => (
            <Chip
              key={o.key}
              label={o.label}
              selected={prefs.dot === o.key}
              onPress={() => set({ dot: o.key })}
              accessibilityLabel={`Nokta: ${o.label}`}
            />
          ))}
        </Group>
        <Group title="Renk">
          {swatches.map((k) => {
            const c = k < 0 ? colors.textSecondary : palette[k];
            const on = prefs.color === k;
            return (
              <PressableScale
                key={k}
                onPress={() => set({ color: k })}
                haptic="selection"
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={k < 0 ? 'Renk: otomatik' : `Renk ${k + 1}`}
                style={{
                  height: 36,
                  minWidth: 36,
                  paddingHorizontal: k < 0 ? space.md : 0,
                  borderRadius: radius.pill,
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexDirection: 'row',
                  gap: 6,
                  borderWidth: 2,
                  borderColor: on ? colors.text : colors.border,
                  backgroundColor: k < 0 ? colors.surfaceAlt : c,
                }}>
                {k < 0 ? (
                  <>
                    <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c }} />
                    <Text variant="subhead">Otomatik</Text>
                  </>
                ) : on ? (
                  <Check size={16} color={colors.bg} strokeWidth={3} />
                ) : null}
              </PressableScale>
            );
          })}
        </Group>
        <Button
          label="Varsayılana dön"
          variant="secondary"
          fullWidth
          onPress={() => set(DEFAULT_CROSSHAIR)}
        />
      </View>
    </Sheet>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="overline" tone="secondary">
        {title.toLocaleUpperCase('tr-TR')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>{children}</View>
    </View>
  );
}
