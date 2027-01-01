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
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { haptics, type HapticKind } from '@/lib/haptics';
import { motion } from '@/theme/tokens';

import { pressTarget } from './press';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PressableScaleProps extends Omit<PressableProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** Scale while pressed (default 0.97) — a soft, springy "squish". Rows dim instead. */
  scaleTo?: number;
  /** Haptic fired on press. */
  haptic?: HapticKind | false;
}

export function PressableScale({
  scaleTo = 0.97,
  haptic = 'light',
  style,
  onPressIn,
  onPressOut,
  onPress,
  disabled,
  children,
  ...rest
}: PressableScaleProps) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const target = pressTarget(scaleTo);
  // The press dims on top of whatever opacity the style asks for (a disabled row stays faint).
  const base = StyleSheet.flatten(style)?.opacity;
  const resting = typeof base === 'number' ? base : 1;
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: resting * opacity.get(),
    transform: [{ scale: scale.get() }],
  }));

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e: GestureResponderEvent) => {
        scale.set(withSpring(target.scale, motion.springSnappy));
        opacity.set(target.opacity);
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        scale.set(withSpring(1, motion.springBouncy));
        opacity.set(withTiming(1, { duration: 180 }));
        onPressOut?.(e);
      }}
      onPress={(e: GestureResponderEvent) => {
        if (haptic) haptics[haptic]();
        onPress?.(e);
      }}
      style={[style, animatedStyle]}>
      {children}
    </AnimatedPressable>
  );
}
