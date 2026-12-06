import React, { useRef, useState } from 'react';
import {
  ActivityIndicator, Image, PanResponder, Pressable, StyleSheet, Text, View,
} from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import { Colors } from '@/constants/theme';

const SIZE = 190;          // circle diameter in px
const MIN_Z = 1;
const MAX_Z = 2;

function clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }

/**
 * Circular avatar cropper — mirrors the web signup flow: drag to pan,
 * slider to zoom (1–2×), thirds grid overlay. On "Use photo" the visible
 * circle is baked into a square JPEG via ImageManipulator.
 */
export default function CircleCrop({ uri, onDone, onRetake }: {
  uri: string;
  onDone: (result: { uri: string; b64?: string }) => void;
  onRetake: () => void;
}) {
  const [nat, setNat] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [slider, setSlider] = useState(0); // 0..1 across MIN_Z..MAX_Z
  const [trackW, setTrackW] = useState(0);
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);

  // Base cover scale: image always covers the circle at zoom 1.
  const base = nat.w && nat.h ? Math.max(SIZE / nat.w, SIZE / nat.h) : 0;
  const scale = base * zoom;
  const dispW = nat.w * scale, dispH = nat.h * scale;
  const maxPanX = Math.max(0, (dispW - SIZE) / 2);
  const maxPanY = Math.max(0, (dispH - SIZE) / 2);

  const clampFor = (z: number, p: { x: number; y: number }) => {
    const s = base * z;
    const mx = Math.max(0, (nat.w * s - SIZE) / 2);
    const my = Math.max(0, (nat.h * s - SIZE) / 2);
    return { x: clamp(p.x, -mx, mx), y: clamp(p.y, -my, my) };
  };
  const clampPan = (p: { x: number; y: number }) => clampFor(zoom, p);
  const shownPan = clampPan(pan);

  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    Image.getSize(uri, (w, h) => setNat({ w, h }), () => setNat({ w: SIZE, h: SIZE }));
  }, [uri]);

  // One-finger drag pans; two-finger pinch zooms (and pans via midpoint).
  // Touch positions are tracked manually — PanResponder's gestureState.dx is
  // cumulative from grant and can't be re-based when a pinch drops to one finger.
  const panRef = useRef({ x: 0, y: 0 });
  const gesture = useRef({
    pinch: false, dist: 0, zoom0: 1, pan0: { x: 0, y: 0 }, mid0: { x: 0, y: 0 },
    panBase: { x: 0, y: 0 }, touch0: { x: 0, y: 0 },
  });
  const applyPan = (p: { x: number; y: number }) => {
    panRef.current = p;
    setPan(p);
  };
  const setZoomBoth = (z: number) => {
    const c = clamp(z, MIN_Z, MAX_Z);
    setZoom(c);
    setSlider((c - MIN_Z) / (MAX_Z - MIN_Z));
  };
  const dist = (t: readonly { pageX: number; pageY: number }[]) => Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
  const mid = (t: readonly { pageX: number; pageY: number }[]) => ({ x: (t[0].pageX + t[1].pageX) / 2, y: (t[0].pageY + t[1].pageY) / 2 });

  const panResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: (e) => {
      const t = e.nativeEvent.touches;
      const g = gesture.current;
      if (t.length >= 2) {
        g.pinch = true; g.dist = dist(t); g.zoom0 = zoom;
        g.pan0 = { ...panRef.current }; g.mid0 = mid(t);
      } else {
        g.pinch = false;
        g.panBase = { ...panRef.current };
        g.touch0 = { x: t[0].pageX, y: t[0].pageY };
      }
    },
    onPanResponderMove: (e) => {
      const t = e.nativeEvent.touches;
      const g = gesture.current;
      if (t.length >= 2) {
        if (!g.pinch || !g.dist) {
          g.pinch = true; g.dist = dist(t); g.zoom0 = zoom;
          g.pan0 = { ...panRef.current }; g.mid0 = mid(t);
          return;
        }
        const z = clamp(g.zoom0 * (dist(t) / g.dist), MIN_Z, MAX_Z);
        const m = mid(t);
        applyPan(clampFor(z, {
          x: g.pan0.x + (m.x - g.mid0.x),
          y: g.pan0.y + (m.y - g.mid0.y),
        }));
        setZoomBoth(z);
      } else {
        if (g.pinch) {
          // Pinch just ended — re-base the single-finger pan on the live values.
          g.pinch = false;
          g.panBase = { ...panRef.current };
          g.touch0 = { x: t[0].pageX, y: t[0].pageY };
          return;
        }
        applyPan(clampPan({
          x: g.panBase.x + (t[0].pageX - g.touch0.x),
          y: g.panBase.y + (t[0].pageY - g.touch0.y),
        }));
      }
    },
    onPanResponderRelease: () => { gesture.current.pinch = false; },
    onPanResponderTerminate: () => { gesture.current.pinch = false; },
  });

  // Custom zoom slider (no native slider dep in this project).
  const sliderResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: (e) => applySlider(e.nativeEvent.locationX),
    onPanResponderMove: (e) => applySlider(e.nativeEvent.locationX),
  });
  function applySlider(x: number) {
    if (!trackW) return;
    const t = clamp(x / trackW, 0, 1);
    setSlider(t);
    const z = MIN_Z + t * (MAX_Z - MIN_Z);
    setZoom(z);
    applyPan(clampFor(z, panRef.current)); // re-clamp pan for the new zoom
  }

  const bake = async () => {
    setBusy(true);
    try {
      // Map the visible circle back into source-image pixels.
      // Displayed image is `scale` px per source px; the circle shows a
      // SIZE/scale square of the source, centred then offset by pan.
      const win = SIZE / scale; // source-px window size
      const cx = nat.w / 2 - shownPan.x / scale;
      const cy = nat.h / 2 - shownPan.y / scale;
      const crop = {
        originX: Math.max(0, Math.round(cx - win / 2)),
        originY: Math.max(0, Math.round(cy - win / 2)),
        width: Math.min(nat.w, Math.round(win)),
        height: Math.min(nat.h, Math.round(win)),
      };
      const r = await ImageManipulator.manipulateAsync(
        uri,
        [{ crop }, { resize: { width: 512 } }],
        { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG, base64: true },
      );
      onDone({ uri: r.uri, b64: r.base64 ?? undefined });
    } catch {
      onDone({ uri });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.wrap}>
      <View style={s.circle} {...panResponder.panHandlers}>
        <Image
          source={{ uri }}
          style={{
            position: 'absolute',
            width: dispW, height: dispH,
            left: (SIZE - dispW) / 2 + shownPan.x,
            top: (SIZE - dispH) / 2 + shownPan.y,
          }}
          resizeMode="cover"
        />
        {/* thirds grid, clipped to the circle */}
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {[1, 2].map(i => (
            <React.Fragment key={i}>
              <View style={[s.gridV, { left: (SIZE / 3) * i }]} />
              <View style={[s.gridH, { top: (SIZE / 3) * i }]} />
            </React.Fragment>
          ))}
        </View>
        {busy && <View style={s.busy}><ActivityIndicator color="#fff" size="small" /></View>}
      </View>

      <View style={s.zoomRow}>
        <Text style={s.zoomLabel}>−</Text>
        <View
          style={s.trackWrap}
          onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
          {...sliderResponder.panHandlers}
        >
          <View style={s.track} />
          <View style={[s.fill, { width: trackW ? slider * (trackW - 26) + 13 : 13 }]} />
          <View style={[s.thumb, { left: trackW ? slider * (trackW - 26) : 0 }]} />
        </View>
        <Text style={s.zoomLabel}>＋</Text>
      </View>
      <Text style={s.zoomHint}>Drag to reposition · pinch or slider to zoom</Text>

      <View style={s.actions}>
        <Pressable onPress={onRetake} style={s.retake}>
          <Text style={s.retakeTxt}>Choose another</Text>
        </Pressable>
        <Pressable onPress={bake} disabled={busy} style={s.use}>
          <Text style={s.useTxt}>{busy ? 'Saving…' : 'Use photo'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 10, paddingVertical: 8 },
  circle: {
    width: SIZE, height: SIZE, borderRadius: SIZE / 2, overflow: 'hidden',
    borderWidth: 4, borderColor: Colors.gold,
    backgroundColor: '#dcebe3',
  },
  gridV: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,0.65)' },
  gridH: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.65)' },
  busy: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' },
  zoomRow: { flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%', maxWidth: 320 },
  zoomLabel: { fontSize: 18, fontWeight: '800', color: '#00564b', width: 22, textAlign: 'center' },
  trackWrap: { flex: 1, height: 34, justifyContent: 'center' },
  track: { height: 5, borderRadius: 3, backgroundColor: 'rgba(26,46,44,0.18)' },
  fill: { position: 'absolute', left: 0, height: 5, borderRadius: 3, backgroundColor: '#087565' },
  thumb: { position: 'absolute', width: 26, height: 26, borderRadius: 13, backgroundColor: '#fff', borderWidth: 2.5, borderColor: '#087565', top: 4 },
  zoomHint: { fontSize: 11.5, color: 'rgba(26,46,44,0.5)', textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  retake: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 99, backgroundColor: 'rgba(26,46,44,0.08)' },
  retakeTxt: { fontSize: 13, fontWeight: '700', color: '#00564b' },
  use: { paddingVertical: 10, paddingHorizontal: 22, borderRadius: 99, backgroundColor: '#00564b' },
  useTxt: { fontSize: 13, fontWeight: '800', color: '#fff' },
});
