import type { ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { haptics, type HapticKind } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { alpha } from '@/theme/themes';
import { motion } from '@/theme/tokens';

import { highlightBox } from './press';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Waits this long before highlighting, so that a scroll does not flash the row it starts on. */
const ROW_PRESS_DELAY = 60;

export interface PressableScaleProps extends Omit<PressableProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** Scale while pressed (default 0.97) — a soft, springy "squish". */
  scaleTo?: number;
  /**
   * For a whole row or card: it stays where it is and a soft rounded highlight appears on it.
   * (Shrinking something that wide looks as if it slid aside and back.)
   */
  highlight?: boolean;
  /** Haptic fired on press. */
  haptic?: HapticKind | false;
}

export function PressableScale({
  scaleTo = 0.97,
  highlight = false,
  haptic = 'light',
  style,
  onPressIn,
  onPressOut,
  onPress,
  disabled,
  children,
  ...rest
}: PressableScaleProps) {
  const { colors, dark } = useTheme();
  const scale = useSharedValue(1);
  const glow = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.get() }));

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      unstable_pressDelay={highlight ? ROW_PRESS_DELAY : undefined}
      onPressIn={(e: GestureResponderEvent) => {
        if (highlight) glow.set(withTiming(1, { duration: 60 }));
        else scale.set(withSpring(scaleTo, motion.springSnappy));
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        // A quick tap still shows it: it comes up fully before it fades away.
        if (highlight) {
          glow.set(withSequence(withTiming(1, { duration: 60 }), withTiming(0, { duration: 260 })));
        } else scale.set(withSpring(1, motion.springBouncy));
        onPressOut?.(e);
      }}
      onPress={(e: GestureResponderEvent) => {
        if (haptic) haptics[haptic]();
        onPress?.(e);
      }}
      style={[style, animatedStyle]}>
      {children}
      {highlight ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              backgroundColor: alpha(colors.text, dark ? 0.09 : 0.06),
              ...highlightBox(StyleSheet.flatten(style) ?? {}),
            },
            glowStyle,
          ]}
        />
      ) : null}
    </AnimatedPressable>
  );
}
