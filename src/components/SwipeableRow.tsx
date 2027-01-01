import type { LucideIcon } from 'lucide-react-native';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, {
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { useColors } from '@/theme/ThemeProvider';
import { PressableScale, Text } from '@/ui';
import { ROW_BLEED, ROW_INSET, ROW_RADIUS } from '@/ui/press';

/**
 * How far (dp) a finger must move sideways before a row starts to swipe. The library's 10 let
 * a tap that rolled a little nudge the row.
 */
const SWIPE_START = 24;
const BUTTON_WIDTH = 64;
const BUTTON_GAP = 6;

export interface SwipeButton {
  icon: LucideIcon;
  label: string;
  color: string;
  bg: string;
  onPress: () => void;
}

/**
 * One button revealed by a swipe. It grows and fades in as the row moves, the one at the
 * outer edge first; at rest it is fully transparent, so nothing shows behind the row.
 */
function RevealedButton({
  button: { icon: Icon, label, color, bg, onPress },
  progress,
  delay,
}: {
  button: SwipeButton;
  progress: SharedValue<number>;
  /** 0–1: the share of the swipe after which this button starts to appear. */
  delay: number;
}) {
  const style = useAnimatedStyle(() => {
    const t = interpolate(progress.get(), [delay, 1], [0, 1], 'clamp');
    return { opacity: t, transform: [{ scale: 0.6 + 0.4 * t }] };
  });
  return (
    <Animated.View style={[{ width: BUTTON_WIDTH }, style]}>
      <PressableScale
        onPress={onPress}
        haptic="light"
        scaleTo={0.92}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          borderRadius: ROW_RADIUS,
          backgroundColor: bg,
        }}>
        <Icon size={20} color={color} strokeWidth={2.4} />
        <Text variant="caption" color={color} numberOfLines={1}>
          {label}
        </Text>
      </PressableScale>
    </Animated.View>
  );
}

function ButtonStrip({
  buttons,
  side,
  progress,
  reveal,
}: {
  buttons: SwipeButton[];
  side: 'left' | 'right';
  progress: SharedValue<number>;
  /** Tells the row how far it is open, for its own rounded backdrop. */
  reveal: SharedValue<number>;
}) {
  useAnimatedReaction(
    () => progress.get(),
    (p) => reveal.set(p),
  );
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: BUTTON_GAP,
        // The space between the buttons and the row itself.
        [side === 'left' ? 'paddingRight' : 'paddingLeft']: BUTTON_GAP,
      }}>
      {buttons.map((button, i) => (
        <RevealedButton
          key={button.label}
          button={button}
          progress={progress}
          delay={(side === 'left' ? i : buttons.length - 1 - i) * 0.2}
        />
      ))}
    </View>
  );
}

/** The row that is open now: opening another closes it, as in a mail list. */
let openRow: SwipeableMethods | null = null;

/**
 * A list row that swipes sideways to show its actions (docs/01-PROJE-DOKUMANI.md §6.2).
 * While it is open the row reads as a rounded card of its own, next to rounded buttons.
 */
export function SwipeableRow({
  left,
  right,
  background,
  children,
}: {
  /** Shown by swiping right / left. */
  left?: SwipeButton[];
  right?: SwipeButton[];
  /** The row's colour: that of the card it sits in. */
  background: string;
  children: ReactNode;
}) {
  const colors = useColors();
  const swipe = useRef<SwipeableMethods>(null);
  const [open, setOpen] = useState(false);
  const leftReveal = useSharedValue(0);
  const rightReveal = useSharedValue(0);
  const backdrop = useAnimatedStyle(() => ({
    opacity: Math.min(1, 4 * Math.max(leftReveal.get(), rightReveal.get())),
  }));
  const closing = (buttons: SwipeButton[]) =>
    buttons.map((b) => ({
      ...b,
      onPress: () => {
        swipe.current?.close();
        b.onPress();
      },
    }));

  return (
    <ReanimatedSwipeable
      ref={swipe}
      friction={1.6}
      leftThreshold={40}
      rightThreshold={40}
      overshootLeft={false}
      overshootRight={false}
      dragOffsetFromLeft={SWIPE_START}
      dragOffsetFromRight={-SWIPE_START}
      onSwipeableWillOpen={() => {
        haptics.selection();
        if (openRow !== swipe.current) openRow?.close();
        openRow = swipe.current;
        setOpen(true);
      }}
      onSwipeableWillClose={() => setOpen(false)}
      // The window the row slides in: rounded, so a row leaving it ends in a curve, not a
      // straight cut. It is as tall as the buttons, and wider than the row's place by the
      // row's own padding, so the content stays where it was.
      containerStyle={{
        marginHorizontal: -ROW_BLEED,
        marginVertical: ROW_INSET,
        borderRadius: ROW_RADIUS,
        overflow: 'hidden',
      }}
      renderLeftActions={
        left?.length
          ? (progress) => (
              <ButtonStrip
                side="left"
                buttons={closing(left)}
                progress={progress}
                reveal={leftReveal}
              />
            )
          : undefined
      }
      renderRightActions={
        right?.length
          ? (progress) => (
              <ButtonStrip
                side="right"
                buttons={closing(right)}
                progress={progress}
                reveal={rightReveal}
              />
            )
          : undefined
      }>
      <View
        style={{
          marginVertical: -ROW_INSET,
          paddingHorizontal: ROW_BLEED,
          backgroundColor: background,
        }}>
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              left: 0,
              right: 0,
              top: ROW_INSET,
              bottom: ROW_INSET,
              borderRadius: ROW_RADIUS,
              backgroundColor: colors.surfaceAlt,
            },
            backdrop,
          ]}
        />
        {children}
        {/* While open, a tap on the row only closes it: it must not also open the asset. */}
        {open ? (
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => swipe.current?.close()}
            accessibilityRole="button"
            accessibilityLabel="Satırı kapat"
          />
        ) : null}
      </View>
    </ReanimatedSwipeable>
  );
}
