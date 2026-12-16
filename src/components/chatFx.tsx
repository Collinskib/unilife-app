import React, { useCallback, useEffect, useRef } from 'react';
import { FlatList, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, {
  interpolate, scrollTo, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { haptic, PressableScale } from '@/components/motion';
import { Colors } from '@/constants/theme';


// Content-size changes are the transcript's cue that a message/image/link
// preview changed height. The signal crosses to the UI runtime, where
// Reanimated dispatches the scroll command; JS never animates frames.
export function useChatAutoScroll<Item>() {
  const flat = useAnimatedRef<FlatList<Item>>();
  const contentHeight = useSharedValue(0);
  const scrollSignal = useSharedValue(0);
  const sawPopulatedTranscript = useRef(false);
  const reduced = useReducedMotion();

  useAnimatedReaction(
    () => scrollSignal.get(),
    (signal, previous) => {
      if (previous !== null && signal !== previous) {
        scrollTo(flat, 0, contentHeight.get(), true);
      }
    },
  );

  const onContentSizeChange = useCallback((_width: number, height: number, populated: boolean) => {
    contentHeight.set(height);
    // Opening an existing conversation should land at the bottom instantly;
    // only later size changes (new messages, media, previews) earn motion.
    if (populated && !sawPopulatedTranscript.current) {
      sawPopulatedTranscript.current = true;
      flat.current?.scrollToEnd({ animated: false });
      return;
    }
    if (reduced || !sawPopulatedTranscript.current) {
      flat.current?.scrollToEnd({ animated: false });
      return;
    }
    scrollSignal.set(scrollSignal.get() + 1);
  }, [contentHeight, flat, reduced, scrollSignal]);

  return { flat, onContentSizeChange };
}

// New-message entrance: a short UI-thread spring combining fade, lift and a
// small directional slide. It runs only for ids marked as truly new by the
// screen — not when FlatList remounts rows during ordinary scrolling.
export function MessageEntrance({ mine, animate, onEntered, children, style }: {
  mine: boolean;
  animate: boolean;
  onEntered?: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const active = animate && !reduced;
  const progress = useSharedValue(active ? 0 : 1);

  useEffect(() => {
    if (!animate) return undefined;
    if (!active) {
      onEntered?.();
      return undefined;
    }
    progress.set(withSpring(1, { duration: 320, dampingRatio: 0.78 }));
    // Keep the "new" flag through the spring so an optimistic bubble replaced
    // by its server copy mid-flight doesn't visibly vanish and restart cold.
    const done = setTimeout(() => onEntered?.(), 340);
    return () => clearTimeout(done);
    // Mount-only entrance; deliberately not retriggered by prop churn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const anim = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [
      { translateX: interpolate(progress.get(), [0, 1], [mine ? 28 : -28, 0]) },
      { translateY: interpolate(progress.get(), [0, 1], [14, 0]) },
      { scale: interpolate(progress.get(), [0, 1], [0.96, 1]) },
    ],
  }));

  return <Animated.View style={[anim, style]}>{children}</Animated.View>;
}

// The send arrow pops in only when composition becomes sendable. PressableScale
// supplies the 0.9 squish; the haptic fires at the commit, with the visual.
export function SendButton({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (!reduced) progress.set(withSpring(1, { duration: 280, dampingRatio: 0.72 }));
  }, [progress, reduced]);

  const pop = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [
      { translateY: interpolate(progress.get(), [0, 1], [20, 0]) },
      { scale: interpolate(progress.get(), [0, 1], [0.5, 1]) },
    ],
  }));

  return (
    <Animated.View style={pop}>
      <PressableScale
        onPress={() => { haptic.light(); onPress(); }}
        disabled={disabled}
        scaleTo={0.9}
        hitSlop={8}
        accessibilityLabel="Send message"
        style={[fx.sendButton, disabled && { opacity: 0.45 }]}
      >
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
          <Path d="M12 19V5m0 0-6 6m6-6 6 6" stroke={Colors.tealDeep} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </PressableScale>
    </Animated.View>
  );
}

// Date pills float in the transcript, visually pinned into the timeline by
// two hairlines rather than sitting as isolated centered chips.
export function ChatDateDivider({ label }: { label: string }) {
  return (
    <View style={fx.dayWrap}>
      <View style={fx.dayLine} />
      <View style={fx.dayPill}>
        <BlurView intensity={16} tint="dark" pointerEvents="none" style={StyleSheet.absoluteFill} />
        <Text style={fx.dayText}>{label}</Text>
      </View>
      <View style={fx.dayLine} />
    </View>
  );
}

const fx = StyleSheet.create({
  sendButton: {
    width: 42, height: 42, borderRadius: 21,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.gold,
    shadowColor: Colors.gold, shadowOpacity: 0.4, shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 }, elevation: 5,
  },
  sendText: { color: Colors.tealDeep, fontSize: 17, fontWeight: '800', marginTop: -1 },
  dayWrap: { flexDirection: 'row', alignItems: 'center', marginVertical: 10, gap: 10 },
  dayLine: { flex: 1, height: 1, backgroundColor: 'rgba(247,244,232,0.10)' },
  dayPill: {
    backgroundColor: 'rgba(247,244,232,0.10)', borderWidth: 1, borderColor: 'rgba(247,244,232,0.10)',
    borderRadius: 99, paddingHorizontal: 14, paddingVertical: 3, overflow: 'hidden',
  },
  dayText: { color: Colors.muted, fontSize: 10.5, fontWeight: '700', letterSpacing: 0.2 },
});
