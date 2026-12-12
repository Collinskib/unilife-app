import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { useAuth } from '@/lib/auth';
import { EASE_IN_OUT, EASE_OUT } from '@/components/motion';
import { Colors } from '@/constants/theme';

const LOGO_SIZE = 148;
const RING_SIZE = Math.round(LOGO_SIZE * 1.1);
const GLOW_SIZE = LOGO_SIZE * 0.9;
const GLOW_BLUR_SIZE = LOGO_SIZE + 64;
const GLOW_BLUR_CENTER = GLOW_BLUR_SIZE / 2;
const RING_CENTER = RING_SIZE / 2;
const RING_RADIUS = (RING_SIZE - 4) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const RING_ARC_LENGTH = RING_CIRCUMFERENCE * 0.18;
const EXIT_DURATION = 400;

export default function Index() {
  const { user, ready } = useAuth();
  const reducedMotion = useReducedMotion();
  const [shouldRedirect, setShouldRedirect] = useState(false);
  const [progressTrackWidth, setProgressTrackWidth] = useState(0);

  const containerOpacity = useSharedValue(1);
  const containerScale = useSharedValue(1);
  const logoOpacity = useSharedValue(0);
  const logoScale = useSharedValue(0.8);
  const glowOpacity = useSharedValue(0.1);
  const ringRotation = useSharedValue(0);
  const wordmarkOpacity = useSharedValue(0);
  const wordmarkTranslateY = useSharedValue(10);
  const progressTranslateX = useSharedValue(0);
  const progressOpacity = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) {
      logoOpacity.set(1);
      logoScale.set(1);
      glowOpacity.set(0.24);
      ringRotation.set(0);
      wordmarkOpacity.set(1);
      wordmarkTranslateY.set(0);
      return undefined;
    }

    logoOpacity.set(withTiming(1, { duration: 260, easing: EASE_OUT }));
    logoScale.set(withSpring(1, { damping: 12, stiffness: 150 }));
    glowOpacity.set(withRepeat(
      withTiming(0.4, { duration: 1000, easing: EASE_IN_OUT }),
      -1,
      true,
    ));
    ringRotation.set(withRepeat(
      withTiming(360, { duration: 3000, easing: Easing.linear }),
      -1,
      false,
    ));
    wordmarkOpacity.set(withDelay(
      300,
      withTiming(1, { duration: 240, easing: EASE_OUT }),
    ));
    wordmarkTranslateY.set(withDelay(
      300,
      withTiming(0, { duration: 240, easing: EASE_OUT }),
    ));

    return () => {
      cancelAnimation(logoOpacity);
      cancelAnimation(logoScale);
      cancelAnimation(glowOpacity);
      cancelAnimation(ringRotation);
      cancelAnimation(wordmarkOpacity);
      cancelAnimation(wordmarkTranslateY);
    };
  }, [
    glowOpacity,
    logoOpacity,
    logoScale,
    reducedMotion,
    ringRotation,
    wordmarkOpacity,
    wordmarkTranslateY,
  ]);

  useEffect(() => {
    if (!progressTrackWidth) return undefined;

    const progressWidth = progressTrackWidth * 0.34;
    if (reducedMotion) {
      progressTranslateX.set((progressTrackWidth - progressWidth) / 2);
      progressOpacity.set(withRepeat(
        withTiming(0.4, { duration: 900, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.Never }),
        -1,
        true,
      ));
    } else {
      progressOpacity.set(1);
      progressTranslateX.set(-progressWidth);
      progressTranslateX.set(withRepeat(
        withTiming(progressTrackWidth, { duration: 1400, easing: Easing.linear }),
        -1,
        false,
      ));
    }

    return () => {
      cancelAnimation(progressTranslateX);
      cancelAnimation(progressOpacity);
    };
  }, [progressOpacity, progressTrackWidth, progressTranslateX, reducedMotion]);

  useEffect(() => {
    if (!ready) return undefined;

    containerOpacity.set(withTiming(0, { duration: EXIT_DURATION, easing: EASE_OUT }));
    containerScale.set(withTiming(reducedMotion ? 1 : 1.05, {
      duration: EXIT_DURATION,
      easing: EASE_OUT,
    }));

    const redirectTimer = setTimeout(() => setShouldRedirect(true), EXIT_DURATION + 20);
    return () => clearTimeout(redirectTimer);
  }, [containerOpacity, containerScale, ready, reducedMotion]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.get(),
    transform: [{ scale: containerScale.get() }],
  }));

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.get(),
    transform: [{ scale: logoScale.get() }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    opacity: glowOpacity.get(),
    shadowOpacity: glowOpacity.get(),
  }));

  const haloStyle = useAnimatedStyle(() => ({
    opacity: glowOpacity.get(),
  }));

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${ringRotation.get()}deg` }],
  }));

  const wordmarkStyle = useAnimatedStyle(() => ({
    opacity: wordmarkOpacity.get(),
    transform: [{ translateY: wordmarkTranslateY.get() }],
  }));

  const progressStyle = useAnimatedStyle(() => ({
    opacity: progressOpacity.get(),
    transform: [{ translateX: progressTranslateX.get() }],
  }));

  if (ready && shouldRedirect) {
    return <Redirect href={user ? '/(tabs)/home' : '/login'} />;
  }

  return (
    <Animated.View style={[styles.screen, containerStyle]}>
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <View style={styles.hero}>
          <View style={styles.logoStage}>
            <Animated.View pointerEvents="none" style={[styles.glowBlur, haloStyle]}>
              <Svg width={GLOW_BLUR_SIZE} height={GLOW_BLUR_SIZE}>
                <Defs>
                  <RadialGradient id="logoGlow" cx="50%" cy="50%" r="50%">
                    <Stop offset="0%" stopColor={Colors.gold} stopOpacity={0.9} />
                    <Stop offset="55%" stopColor={Colors.gold} stopOpacity={0.55} />
                    <Stop offset="100%" stopColor={Colors.gold} stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Circle
                  cx={GLOW_BLUR_CENTER}
                  cy={GLOW_BLUR_CENTER}
                  r={GLOW_BLUR_CENTER}
                  fill="url(#logoGlow)"
                />
              </Svg>
            </Animated.View>
            <Animated.View style={[styles.ringMotion, ringStyle]}>
              <View style={styles.ringCircle} />
              <Svg width={RING_SIZE} height={RING_SIZE}>
                <Circle
                  cx={RING_CENTER}
                  cy={RING_CENTER}
                  r={RING_RADIUS}
                  stroke={Colors.gold}
                  strokeWidth={4}
                  strokeLinecap="round"
                  strokeOpacity={0.95}
                  strokeDasharray={`${RING_ARC_LENGTH} ${RING_CIRCUMFERENCE - RING_ARC_LENGTH}`}
                  fill="none"
                />
              </Svg>
            </Animated.View>
            <Animated.View pointerEvents="none" style={[styles.glow, glowStyle]} />
            <Animated.View style={[styles.logoShell, logoStyle]}>
              <Image
                source={require('@/assets/images/splash-icon.png')}
                style={styles.logo}
                resizeMode="contain"
                accessibilityLabel="UniLife logo"
              />
            </Animated.View>
          </View>
          <Animated.Text style={[styles.wordmark, wordmarkStyle]}>UniLife</Animated.Text>
        </View>

        <View
          style={styles.progressTrack}
          onLayout={(event) => setProgressTrackWidth(event.nativeEvent.layout.width)}
        >
          {progressTrackWidth > 0 ? (
            <Animated.View style={[styles.progressFill, progressStyle]} />
          ) : null}
        </View>
      </SafeAreaView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.teal,
  },
  safe: {
    flex: 1,
  },
  hero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 44,
  },
  logoStage: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringMotion: {
    position: 'absolute',
    width: RING_SIZE,
    height: RING_SIZE,
  },
  ringCircle: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: RING_SIZE / 2,
    borderWidth: 2,
    borderColor: Colors.gold,
    backgroundColor: 'transparent',
    opacity: 0.38,
  },
  glow: {
    position: 'absolute',
    left: (RING_SIZE - GLOW_SIZE) / 2,
    top: (RING_SIZE - GLOW_SIZE) / 2,
    width: GLOW_SIZE,
    height: GLOW_SIZE,
    borderRadius: 34,
    backgroundColor: 'rgba(245,184,0,0.04)',
    shadowColor: Colors.gold,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 0 },
  },
  glowBlur: {
    position: 'absolute',
    left: (RING_SIZE - GLOW_BLUR_SIZE) / 2,
    top: (RING_SIZE - GLOW_BLUR_SIZE) / 2,
    width: GLOW_BLUR_SIZE,
    height: GLOW_BLUR_SIZE,
    mixBlendMode: 'screen',
  },
  logoShell: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
  },
  logo: {
    width: '100%',
    height: '100%',
  },
  wordmark: {
    marginTop: 26,
    color: Colors.cream,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 2,
  },
  progressTrack: {
    width: '80%',
    height: 2,
    alignSelf: 'center',
    overflow: 'hidden',
    borderRadius: 2,
    backgroundColor: 'rgba(247,244,232,0.16)',
    marginBottom: 30,
  },
  progressFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '34%',
    borderRadius: 2,
    backgroundColor: Colors.gold,
  },
});
