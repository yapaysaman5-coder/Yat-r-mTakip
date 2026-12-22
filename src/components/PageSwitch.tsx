import { LinearGradient } from 'expo-linear-gradient';
import type { LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { Text } from '@/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { motion, radius, softShadow } from '@/theme/tokens';

export interface PageOption<K extends string> {
  key: K;
  label: string;
  icon: LucideIcon;
}

const HEIGHT = 56;
const INSET = 5;

/**
 * A screen's page switch at the top: big buttons in a pill, the chosen one on a sliding thumb in
 * the + button's colours, the other quiet. Larger than the in-page SegmentedControl, so the two
 * levels never read as the same control.
 */
export function PageSwitch<K extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly PageOption<K>[];
  value: K;
  onChange: (key: K) => void;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const index = Math.max(
    0,
    options.findIndex((o) => o.key === value),
  );
  const seg = width > 0 ? (width - INSET * 2) / options.length : 0;
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: withSpring(index * seg, motion.springSnappy) }],
  }));
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View
      onLayout={onLayout}
      accessibilityRole="tablist"
      style={{
        height: HEIGHT,
        borderRadius: radius.pill,
        backgroundColor: colors.surfaceAlt,
        borderWidth: 1,
        borderColor: colors.border,
        padding: INSET - 1,
        flexDirection: 'row',
      }}>
      {seg > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              top: INSET - 1,
              left: INSET - 1,
              bottom: INSET - 1,
              width: seg,
              borderRadius: radius.pill,
              overflow: 'hidden',
              boxShadow: softShadow(colors.ctaGradient[0], 2),
            },
            thumb,
          ]}>
          {/* The + button's fill: textOnAccent is checked against it in every theme. */}
          <LinearGradient
            colors={colors.ctaGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ flex: 1 }}
          />
        </Animated.View>
      ) : null}
      {options.map((o) => {
        const on = o.key === value;
        const ink = on ? colors.textOnAccent : colors.textSecondary;
        const Icon = o.icon;
        return (
          <Pressable
            key={o.key}
            onPress={() => {
              if (on) return;
              haptics.selection();
              onChange(o.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}>
            <Icon size={20} color={ink} strokeWidth={on ? 2.4 : 2} />
            <Text
              variant="title3"
              color={ink}
              style={{ fontSize: 19, lineHeight: 24, letterSpacing: -0.3 }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
