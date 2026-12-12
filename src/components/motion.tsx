import React from 'react';
import { Pressable, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

// Shared motion language — one set of curves/springs so every screen agrees.
// Curves: ease-out for entrances, iOS sheet curve for morphs. Springs use
// Reanimated 4's duration/dampingRatio form.
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
export const SPRING_SETTLE = { duration: 400, dampingRatio: 1 };
export const SPRING_SNAP = { duration: 400, dampingRatio: 0.8 };
export const SPRING_PRESS = { duration: 150, dampingRatio: 1 };

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// Universal press feedback: scale 0.97 in ~120ms on press-in, spring back on
// release. Replaces per-screen pressed opacity where a physical feel is wanted.
export function PressableScale({
  children, onPress, onLongPress, disabled, style, hitSlop, accessibilityLabel, scaleTo = 0.97, delayLongPress,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  hitSlop?: number;
  accessibilityLabel?: string;
  scaleTo?: number;
  delayLongPress?: number;
}) {
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <AnimatedPressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={delayLongPress}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityLabel={accessibilityLabel}
      onPressIn={() => { scale.set(withTiming(scaleTo, { duration: 120, easing: EASE_OUT })); }}
      onPressOut={() => { scale.set(withSpring(1, SPRING_PRESS)); }}
      style={[anim, style, disabled && { opacity: 0.55 }]}
    >
      {children}
    </AnimatedPressable>
  );
}

// One haptic per semantic commit — never per frame, never the only feedback.
export const haptic = {
  selection: () => { Haptics.selectionAsync().catch(() => {}); },
  light: () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); },
  medium: () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); },
  success: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); },
};
