// Floating foreground reply surface for chat pushes. It lives outside the
// navigator so it can float above every screen without changing chat logic.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View,
  type TextInputInstance,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  Extrapolation, FadeIn, FadeOut, LinearTransition, cancelAnimation, interpolate,
  useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { api } from '@/lib/api';
import { InAppMessage, subscribeToInAppMessages } from '@/lib/inAppMessages';
import { Avatar } from '@/components/ui';
import { EASE_IN_OUT, EASE_OUT, PressableScale, haptic } from '@/components/motion';
import { Colors, Radius, Shadows } from '@/constants/theme';

const ENTER_Y = -170;
const EXIT_Y = -190;
const FADE_IN = FadeIn.duration(150);
const FADE_OUT = FadeOut.duration(110);
const MORPH_LAYOUT = LinearTransition.duration(180).easing(EASE_IN_OUT);

function project(velocity: number, decelerationRate = 0.998) {
  'worklet';
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

export default function InAppMessageToast() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const inputRef = useRef<TextInputInstance>(null);
  const messageRef = useRef<InAppMessage | null>(null);
  const generationRef = useRef(0);
  const [message, setMessage] = useState<InAppMessage | null>(null);
  const [replying, setReplying] = useState(false);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'error' | 'sent'>('idle');

  const translateY = useSharedValue(ENTER_Y);
  const dragStartY = useSharedValue(0);
  const scale = useSharedValue(0.95);
  const opacity = useSharedValue(0);

  const finishDismiss = useCallback(() => {
    messageRef.current = null;
    setMessage(null);
    setReplying(false);
    setStatus('idle');
    setDraft('');
  }, []);

  const dismiss = useCallback(() => {
    const generation = ++generationRef.current;
    opacity.set(withTiming(0, { duration: reducedMotion ? 100 : 150, easing: EASE_OUT }));
    translateY.set(withTiming(reducedMotion ? 0 : EXIT_Y, {
      duration: reducedMotion ? 100 : 180,
      easing: EASE_OUT,
    }));
    scale.set(withTiming(0.96, { duration: 150, easing: EASE_OUT }));
    setTimeout(() => {
      if (generationRef.current === generation) finishDismiss();
    }, reducedMotion ? 110 : 190);
  }, [finishDismiss, opacity, reducedMotion, scale, translateY]);

  useEffect(() => {
    messageRef.current = message;
  }, [message]);

  useEffect(() => subscribeToInAppMessages((next) => {
    const current = messageRef.current;
    if (
      current
      && current.chatId === next.chatId
      && current.senderName === next.senderName
      && current.body === next.body
    ) {
      return;
    }
    generationRef.current += 1;
    messageRef.current = next;
    setMessage(next);
    setReplying(false);
    setStatus('idle');
    setDraft('');
  }), []);

  useEffect(() => {
    if (!message) return;
    if (reducedMotion) {
      translateY.set(0);
      scale.set(1);
      opacity.set(withTiming(1, { duration: 120 }));
    } else {
      translateY.set(ENTER_Y);
      scale.set(0.95);
      opacity.set(0);
      opacity.set(withTiming(1, { duration: 170, easing: EASE_OUT }));
      translateY.set(withSpring(0, { duration: 400, dampingRatio: 0.8 }));
      scale.set(withSpring(1, { duration: 400, dampingRatio: 0.8 }));
    }
  }, [message, opacity, reducedMotion, scale, translateY]);

  useEffect(() => {
    if (!message || replying || status === 'sending' || status === 'error') return;
    const timer = setTimeout(dismiss, status === 'sent' ? 850 : 6500);
    return () => clearTimeout(timer);
  }, [dismiss, message, replying, status]);

  const pan = usePanGesture({
    activeOffsetY: [-10, 1000],
    failOffsetX: [-28, 28],
    onBegin: () => {
      'worklet';
      cancelAnimation(translateY);
      dragStartY.set(translateY.get());
    },
    onUpdate: (event) => {
      'worklet';
      const next = dragStartY.get() + event.translationY;
      translateY.set(next < 0 ? next : next * 0.12);
      opacity.set(interpolate(translateY.get(), [ENTER_Y, 0], [0.25, 1], Extrapolation.CLAMP));
      scale.set(interpolate(translateY.get(), [ENTER_Y, 0], [0.96, 1], Extrapolation.CLAMP));
    },
    onDeactivate: (event) => {
      'worklet';
      const projected = translateY.get() + project(event.velocityY);
      if (!event.canceled && projected < -46) {
        opacity.set(withTiming(0, { duration: 140, easing: EASE_OUT }));
        translateY.set(withTiming(EXIT_Y, { duration: 170, easing: EASE_OUT }, (finished) => {
          if (finished) scheduleOnRN(finishDismiss);
        }));
      } else {
        opacity.set(withTiming(1, { duration: 120, easing: EASE_OUT }));
        translateY.set(withSpring(0, { duration: 300, dampingRatio: 0.8, velocity: event.velocityY }));
        scale.set(withSpring(1, { duration: 300, dampingRatio: 0.8, velocity: event.velocityY }));
      }
    },
  });

  const animatedCardStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [
      { translateY: translateY.get() },
      { scale: scale.get() },
    ],
  }));

  const startReply = useCallback(() => {
    haptic.light();
    setStatus('idle');
    setReplying(true);
    setTimeout(() => inputRef.current?.focus(), 90);
  }, []);

  const openChat = useCallback(() => {
    if (!message) return;
    router.push(`/chat/${encodeURIComponent(message.chatId)}` as never);
    dismiss();
  }, [dismiss, message, router]);

  const sendReply = useCallback(async () => {
    const body = draft.trim();
    if (!message || !body || status === 'sending') return;
    haptic.light();
    setStatus('sending');
    try {
      await api.post(`/chat/${encodeURIComponent(message.chatId)}`, { body });
      void api.post(`/chat/${encodeURIComponent(message.chatId)}`, { do: 'read' }).catch(() => {});
      haptic.success();
      setDraft('');
      setReplying(false);
      setStatus('sent');
    } catch {
      setReplying(false);
      setStatus('error');
    }
  }, [draft, message, status]);

  if (!message) return null;

  const error = status === 'error';
  const sent = status === 'sent';

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.overlay]}>
      <GestureDetector gesture={pan}>
        <Animated.View
          style={[
            styles.card,
            Shadows.card,
            { top: insets.top + 8 },
            animatedCardStyle,
          ]}
        >
          <Pressable onPress={openChat} disabled={replying || sent} style={styles.avatarTouch}>
            <Avatar uri={message.avatarUrl} name={message.senderName} size={42} />
          </Pressable>

          {!replying ? (
            <Animated.View key="copy" entering={FADE_IN} exiting={FADE_OUT} layout={reducedMotion ? undefined : MORPH_LAYOUT} style={styles.copyWrap}>
              <Pressable onPress={openChat} disabled={sent}>
                <View style={styles.titleRow}>
                  <Text numberOfLines={1} style={styles.sender}>{message.senderName}</Text>
                  <View style={[styles.liveDot, error && styles.errorDot, sent && styles.sentDot]} />
                </View>
                <Text numberOfLines={1} style={[styles.body, error && styles.errorText, sent && styles.sentText]}>
                  {error ? 'Failed to send. Tap to retry.' : sent ? 'Reply sent ✨' : message.body}
                </Text>
              </Pressable>
            </Animated.View>
          ) : (
            <Animated.View key="input" entering={FADE_IN} exiting={FADE_OUT} layout={reducedMotion ? undefined : MORPH_LAYOUT} style={styles.inputWrap}>
              <TextInput
                ref={inputRef}
                value={draft}
                onChangeText={setDraft}
                placeholder={`Reply to ${message.senderName}…`}
                placeholderTextColor="rgba(26,46,44,0.42)"
                style={styles.input}
                editable={status !== 'sending'}
                returnKeyType="send"
                onSubmitEditing={sendReply}
                blurOnSubmit
                multiline={false}
              />
            </Animated.View>
          )}

          {!replying ? (
            <Animated.View key="reply-action" entering={FADE_IN} exiting={FADE_OUT} layout={reducedMotion ? undefined : MORPH_LAYOUT}>
              <PressableScale
                onPress={error ? startReply : sent ? dismiss : startReply}
                hitSlop={8}
                accessibilityLabel={error ? 'Retry reply' : sent ? 'Dismiss sent confirmation' : 'Reply to message'}
                style={[styles.replyPill, error && styles.retryPill, sent && styles.sentPill]}
              >
                <Text style={[styles.replyText, sent && styles.sentPillText]}>
                  {error ? 'Retry' : sent ? 'Done' : 'Reply'}
                </Text>
              </PressableScale>
            </Animated.View>
          ) : (
            <Animated.View key="send-action" entering={FADE_IN} exiting={FADE_OUT} layout={reducedMotion ? undefined : MORPH_LAYOUT}>
              <PressableScale
                onPress={sendReply}
                disabled={!draft.trim() || status === 'sending'}
                hitSlop={8}
                accessibilityLabel="Send reply"
                style={[styles.sendButton, (!draft.trim() || status === 'sending') && styles.sendDisabled]}
              >
                {status === 'sending' ? (
                  <ActivityIndicator size="small" color={Colors.tealDeep} />
                ) : (
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                    <Path d="M12 19V5m0 0-6 6m6-6 6 6" stroke={Colors.tealDeep} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                )}
              </PressableScale>
            </Animated.View>
          )}

          <PressableScale
            onPress={replying ? () => { setReplying(false); setStatus('idle'); } : dismiss}
            hitSlop={10}
            accessibilityLabel={replying ? 'Cancel reply' : 'Dismiss notification'}
            style={styles.closeButton}
          >
            <Text style={styles.closeText}>×</Text>
          </PressableScale>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    zIndex: 1000,
    elevation: 1000,
  },
  card: {
    position: 'absolute',
    left: 14,
    right: 14,
    minHeight: 66,
    borderRadius: Radius.lg,
    backgroundColor: Colors.cream,
    borderWidth: 1,
    borderColor: 'rgba(8,48,46,0.12)',
    paddingLeft: 12,
    paddingRight: 10,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatarTouch: {
    borderRadius: 21,
  },
  copyWrap: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 1,
  },
  sender: {
    flexShrink: 1,
    color: Colors.ink,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.1,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.gold,
  },
  errorDot: {
    backgroundColor: Colors.danger,
  },
  sentDot: {
    backgroundColor: Colors.tealLight,
  },
  body: {
    color: 'rgba(26,46,44,0.66)',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  errorText: {
    color: Colors.danger,
    fontWeight: '700',
  },
  sentText: {
    color: Colors.tealLight,
    fontWeight: '800',
  },
  inputWrap: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  input: {
    height: 42,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.76)',
    borderWidth: 1,
    borderColor: 'rgba(11,61,58,0.12)',
    color: Colors.ink,
    fontSize: 14,
    fontWeight: '600',
    paddingHorizontal: 13,
    paddingVertical: 0,
  },
  replyPill: {
    minWidth: 64,
    height: 38,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.gold,
    paddingHorizontal: 15,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.38)',
  },
  retryPill: {
    backgroundColor: Colors.danger,
  },
  sentPill: {
    backgroundColor: 'rgba(11,61,58,0.1)',
  },
  replyText: {
    color: Colors.tealDeep,
    fontSize: 13,
    fontWeight: '900',
  },
  sentPillText: {
    color: Colors.teal,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.gold,
  },
  sendDisabled: {
    opacity: 0.48,
  },
  sendText: {
    color: Colors.tealDeep,
    fontSize: 19,
    fontWeight: '900',
    marginTop: -1,
  },
  closeButton: {
    width: 28,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -4,
  },
  closeText: {
    color: 'rgba(26,46,44,0.42)',
    fontSize: 24,
    lineHeight: 25,
    fontWeight: '300',
  },
});
