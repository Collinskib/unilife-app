import React, { useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { useVideoPlayer, VideoView } from 'expo-video';
import { mediaUrl } from '@/lib/api';
import { Colors } from '@/constants/theme';

type Slide = { type: 'image' | 'video'; uri: string };

function slidesFor(images?: (string | null | undefined)[], video?: string | null): Slide[] {
  const out: Slide[] = [];
  const videoUri = mediaUrl(video);
  if (videoUri) out.push({ type: 'video', uri: videoUri });
  for (const image of images ?? []) {
    const uri = mediaUrl(image);
    if (uri) out.push({ type: 'image', uri });
  }
  return out.slice(0, 6);
}

function AutoVideo({ uri, nativeControls = false }: { uri: string; nativeControls?: boolean }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return <VideoView player={player} style={styles.fill} contentFit="cover" nativeControls={nativeControls} />;
}

/** Compact auto-advancing mixed photo/video cover used on event/listing cards. */
export function MediaSlideshow({ images, video, style }: {
  images?: (string | null | undefined)[];
  video?: string | null;
  style?: ViewStyle;
}) {
  const slides = useMemo(() => slidesFor(images, video), [images, video]);
  const [current, setCurrent] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (slides.length < 2) return;
    const id = setInterval(() => setCurrent(i => (i + 1) % slides.length), reduced ? 5200 : 3400);
    return () => clearInterval(id);
  }, [slides.length, reduced]);

  if (!slides.length) return null;
  const slide = slides[Math.min(current, slides.length - 1)];

  return (
    <View pointerEvents="none" style={[styles.container, style]}>
      <Animated.View
        key={`${slide.uri}-${current}`}
        entering={FadeIn.duration(reduced ? 0 : 430)}
        exiting={FadeOut.duration(reduced ? 0 : 300)}
        style={styles.fill}
      >
        {slide.type === 'video'
          ? <AutoVideo uri={slide.uri} />
          : <Image source={{ uri: slide.uri }} style={styles.fill} resizeMode="cover" />}
      </Animated.View>
      {slides.length > 1 && (
        <View style={styles.dots}>
          {slides.map((s, i) => (
            <View key={`${s.uri}-${i}`} style={[styles.dot, i === current && styles.dotOn]} />
          ))}
        </View>
      )}
    </View>
  );
}

/** Swipeable mixed-media gallery for detail pages. */
export function MediaGallery({ images, video, height = 250 }: {
  images?: (string | null | undefined)[];
  video?: string | null;
  height?: number;
}) {
  const slides = useMemo(() => slidesFor(images, video), [images, video]);
  const [width, setWidth] = useState(0);
  const [current, setCurrent] = useState(0);

  if (!slides.length) return null;

  return (
    <View style={{ height, backgroundColor: Colors.tealDeep }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      <Animated.ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onMomentumScrollEnd={e => setCurrent(Math.round(e.nativeEvent.contentOffset.x / Math.max(width, 1)))}
      >
        {slides.map((slide, i) => (
          <View key={`${slide.uri}-${i}`} style={{ width, height }}>
            {slide.type === 'video'
              ? <AutoVideo uri={slide.uri} nativeControls />
              : <Image source={{ uri: slide.uri }} style={styles.fill} resizeMode="cover" />}
          </View>
        ))}
      </Animated.ScrollView>
      {slides.length > 1 && (
        <View style={styles.galleryDots} pointerEvents="none">
          {slides.map((s, i) => (
            <View key={`${s.uri}-dot-${i}`} style={[styles.galleryDot, i === current && styles.galleryDotOn]} />
          ))}
        </View>
      )}
      {slides[Math.min(current, slides.length - 1)]?.type === 'video' && (
        <View pointerEvents="none" style={styles.videoBadge}><Animated.Text style={styles.videoBadgeText}>▶ VIDEO COVER</Animated.Text></View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  dots: {
    position: 'absolute', top: 8, right: 8, flexDirection: 'row', gap: 4,
    backgroundColor: 'rgba(0,0,0,0.24)', borderRadius: 999, paddingHorizontal: 5, paddingVertical: 4,
  },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.62)' },
  dotOn: { width: 13, backgroundColor: Colors.gold },
  galleryDots: { position: 'absolute', bottom: 12, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 7 },
  galleryDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.55)' },
  galleryDotOn: { width: 22, backgroundColor: Colors.gold },
  videoBadge: {
    position: 'absolute', top: 12, left: 12, borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.42)', paddingHorizontal: 10, paddingVertical: 5,
  },
  videoBadgeText: { color: '#fff', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
});
