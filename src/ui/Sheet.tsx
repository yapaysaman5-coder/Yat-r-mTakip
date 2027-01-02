import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { GUTTER, motion, radius, softShadow, space } from '@/theme/tokens';

import { Text } from './Text';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children?: ReactNode;
  /**
   * Long content: the sheet stops below the status bar and its content scrolls; it is then
   * dragged closed by the handle and the title.
   */
  scroll?: boolean;
}

const CLOSE_DISTANCE = 110;
const CLOSE_VELOCITY = 900;

/**
 * Bottom sheet: springs up from the bottom, closes on backdrop tap, Android back,
 * or a downward drag (`scroll`: content taller than the screen scrolls).
 */
export function Sheet({ visible, onClose, title, subtitle, children, scroll }: SheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const [height, setHeight] = useState(0);
  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);
  // The keyboard's height (negative while it is up): the sheet rides on it, so the field being
  // typed into stays in sight. The sheet's own bottom room (the navigation bar) is under it.
  const keyboard = useReanimatedKeyboardAnimation().height;

  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      dragY.set(0);
      progress.set(withSpring(1, motion.springSoft));
    } else {
      progress.set(
        withTiming(0, { duration: motion.base }, (finished) => {
          if (finished) scheduleOnRN(setMounted, false);
        }),
      );
    }
  }, [visible, mounted, progress, dragY]);

  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    onUpdate: (e) => {
      'worklet';
      dragY.set(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > CLOSE_DISTANCE || e.velocityY > CLOSE_VELOCITY) {
        scheduleOnRN(onClose);
      } else {
        dragY.set(withSpring(0, motion.springSoft));
      }
    },
  });

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 1], [0, 1]),
  }));
  const liftStyle = useAnimatedStyle(() => ({
    paddingBottom: Math.max(0, -keyboard.get() - insets.bottom),
  }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.get()) * (height || 700) + dragY.get() }],
  }));

  if (!mounted) return null;

  const frame = {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: GUTTER,
    paddingBottom: insets.bottom + space.xl,
    boxShadow: softShadow(colors.shadow, 3),
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.border,
  };
  const head = (
    <>
      <View style={{ alignItems: 'center', paddingTop: space.sm + 2, paddingBottom: space.md }}>
        <View
          style={{
            width: 42,
            height: 5,
            borderRadius: 3,
            backgroundColor: colors.borderStrong,
          }}
        />
      </View>
      {title ? (
        <View style={{ marginBottom: space.lg, gap: 2 }}>
          <Text variant="title2" accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? (
            <Text variant="footnote" tone="secondary">
              {subtitle}
            </Text>
          ) : null}
        </View>
      ) : null}
    </>
  );

  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View
          style={[
            { position: 'absolute', inset: 0, backgroundColor: colors.overlay },
            backdropStyle,
          ]}>
          <Pressable
            style={{ flex: 1 }}
            onPress={() => {
              haptics.selection();
              onClose();
            }}
            accessibilityRole="button"
            accessibilityLabel="Kapat"
          />
        </Animated.View>
        <Animated.View
          style={[
            { flex: 1, justifyContent: 'flex-end', paddingTop: insets.top + space.lg },
            liftStyle,
          ]}
          pointerEvents="box-none">
          {scroll ? (
            <Animated.View
              onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
              accessibilityViewIsModal
              style={[
                frame,
                // Below the status bar, and shorter while the keyboard is up.
                {
                  maxHeight: screen.height - insets.top - space.lg,
                  paddingBottom: 0,
                  flexShrink: 1,
                },
                sheetStyle,
              ]}>
              <GestureDetector gesture={pan}>
                <View>{head}</View>
              </GestureDetector>
              <ScrollView
                style={{ flexGrow: 0, flexShrink: 1 }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}>
                {children}
              </ScrollView>
            </Animated.View>
          ) : (
            <GestureDetector gesture={pan}>
              <Animated.View
                onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
                accessibilityViewIsModal
                style={[frame, sheetStyle]}>
                {head}
                {children}
              </Animated.View>
            </GestureDetector>
          )}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}
