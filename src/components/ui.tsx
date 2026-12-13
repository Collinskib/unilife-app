import React, { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator, FlatList, Image, Modal, Pressable, StyleSheet, Text,
  TextInput, TextInputProps, View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  Easing, SharedValue, interpolate, interpolateColor, useAnimatedStyle, useSharedValue,
  withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { api } from '@/lib/api';
import { setCampus, useCampus } from '@/lib/campus';
import SideMenu from '@/components/SideMenu';
import { haptic, PressableScale, SPRING_SNAP } from '@/components/motion';
import { Colors, Hairline, Radius, Shadows } from '@/constants/theme';

// ---- logo ----
export function Logo({ size = 30 }: { size?: number }) {
  // Gentle rock on the cap — a full spin reads as a loading spinner, a slow
  // ±10° sway reads as a playful nod. Runs on the UI thread, loops forever.
  const sway = useSharedValue(0);
  useEffect(() => {
    sway.set(withRepeat(
      withSequence(
        withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.quad) }),
        withTiming(0, { duration: 1600, easing: Easing.inOut(Easing.quad) }),
        withTiming(-1, { duration: 1600, easing: Easing.inOut(Easing.quad) }),
        withTiming(0, { duration: 1600, easing: Easing.inOut(Easing.quad) }),
      ),
      -1, false,
    ));
  }, [sway]);
  const capStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${interpolate(sway.get(), [-1, 1], [-10, 10])}deg` }],
  }));
  return (
    <View style={styles.logoRow}>
      <View style={[styles.logoBadge, { width: size + 6, height: size + 6, borderRadius: 11 }, Shadows.glowGold]}>
        <Animated.Text style={[{ fontSize: size * 0.62 }, capStyle]}>🎓</Animated.Text>
      </View>
      <Text style={styles.logoText}>Uni<Text style={{ color: Colors.gold }}>Life</Text></Text>
    </View>
  );
}

// ---- avatar ----
export function Avatar({ uri, name, size = 44, ring = false, style }: {
  uri?: string | null; name?: string; size?: number; ring?: boolean; style?: any;
}) {
  const initials = (name ?? '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const frame = { width: size, height: size, borderRadius: size / 2 };
  const ringStyle = ring ? { borderWidth: 2, borderColor: Colors.gold } : null;
  if (uri) return <Image source={{ uri }} style={[frame, ringStyle, style]} />;
  return (
    <LinearGradient colors={['#FFE083', Colors.gold, Colors.goldDark]} start={{ x: 0.15, y: 0 }} end={{ x: 0.9, y: 1 }}
      style={[frame, ringStyle, style, { alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: Colors.tealDeep, fontWeight: '800', fontSize: size * 0.36 }}>{initials}</Text>
    </LinearGradient>
  );
}

// ---- buttons ----
export function Button({ title, onPress, kind = 'gold', small, disabled, loading }: {
  title: string; onPress?: () => void; kind?: 'gold' | 'ghost' | 'cream' | 'danger'; small?: boolean; disabled?: boolean; loading?: boolean;
}) {
  const bg = kind === 'gold' ? Colors.gold : kind === 'danger' ? Colors.danger : kind === 'cream' ? Colors.cream : 'transparent';
  const fg = kind === 'ghost' ? Colors.cream : Colors.tealDeep;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: bg, borderWidth: kind === 'ghost' ? 1.5 : 0, borderColor: 'rgba(247,244,232,0.4)' },
        kind === 'gold' && { ...Shadows.glowGold, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.35)' },
        small && { paddingVertical: 7, paddingHorizontal: 14 },
        pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
        (disabled || loading) && { opacity: 0.55 },
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={fg} /> : <Text style={[styles.btnText, { color: fg }, small && { fontSize: 13 }]}>{title}</Text>}
    </Pressable>
  );
}

// Save/heart toggle with a spring pop — the pop IS the feedback, haptic is
// paired but never the only signal.
export function SaveHeart({ saved, onPress, style, size = 18 }: {
  saved: boolean; onPress: () => void; style?: any; size?: number;
}) {
  const s = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }] }));
  const toggle = () => {
    s.set(withSequence(withSpring(1.4, { duration: 120 }), withSpring(1, { duration: 220 })));
    haptic.light();
    onPress();
  };
  return (
    <Pressable onPress={toggle} hitSlop={10} style={style}>
      <Animated.Text style={[{ fontSize: size, color: saved ? Colors.gold : Colors.cream, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } }, anim]}>
        {saved ? '♥' : '♡'}
      </Animated.Text>
    </Pressable>
  );
}

// ---- Google sign-in button (Google brand: white pill + multicolor G) ----
export function GoogleButton({ onPress, loading }: { onPress?: () => void; loading?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      style={({ pressed }) => [
        styles.gBtn,
        pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] },
        loading && { opacity: 0.6 },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color="#1F1F1F" />
      ) : (
        <>
          <View style={styles.gIconWrap}>
            <Image source={require('@/assets/images/google-icon.png')} style={{ width: 18, height: 18 }} />
          </View>
          <Text style={styles.gText}>Continue with Google</Text>
        </>
      )}
    </Pressable>
  );
}

// ---- Apple sign-in button (Apple brand: black pill + logo) ----
export function AppleButton({ onPress, loading }: { onPress?: () => void; loading?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      style={({ pressed }) => [
        styles.aBtn,
        pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] },
        loading && { opacity: 0.6 },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={Colors.cream} />
      ) : (
        <>
          <Svg width={15} height={18} viewBox="0 0 384 512">
            <Path
              fill={Colors.cream}
              d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"
            />
          </Svg>
          <Text style={styles.aText}>Continue with Apple</Text>
        </>
      )}
    </Pressable>
  );
}

// ---- inputs ----
export function Input(props: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor="rgba(26,46,44,0.4)"
      {...props}
      style={[styles.input, props.style]}
    />
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

// ---- cream card ----
export function Card({ children, style }: { children: React.ReactNode; style?: any }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

// ---- segmented control (Events | People | Sell) — gold pill slides behind
// the active label on the UI thread; no crossfade, no snap.
const SEG_ICONS: Record<string, string> = { events: '📅', people: '👥', sell: '🏷️' };
const SEG_SLIDE = { damping: 18, stiffness: 200 };
const SEG_PAD = 4;
const SEG_DIVIDER_W = 1;

// Icon pop — the glyph of the newly active segment punches up to 1.25x and
// springs back, once per selection.
function SegItem({ label, active, index, pillX, pillW, onPress }: {
  label: string; active: boolean; index: number;
  pillX: SharedValue<number>; pillW: SharedValue<number>;
  onPress: () => void;
}) {
  const pop = useSharedValue(1);
  useEffect(() => {
    if (active) {
      pop.set(1);
      pop.set(withSequence(withTiming(1.25, { duration: 110 }), withSpring(1, { damping: 14, stiffness: 260 })));
    }
  }, [active, pop]);
  const iconAnim = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  const textAnim = useAnimatedStyle(() => {
    const itemW = pillW.get();
    if (!itemW) return {};
    const itemStart = SEG_PAD + index * (itemW + SEG_DIVIDER_W);
    const prox = 1 - Math.min(Math.abs(pillX.get() - itemStart) / itemW, 1);
    return { color: interpolateColor(prox, [0, 1], ['rgba(247,244,232,0.7)', Colors.ink]) };
  });
  const iconColorAnim = useAnimatedStyle(() => {
    const itemW = pillW.get();
    if (!itemW) return { opacity: 0.55 };
    const itemStart = SEG_PAD + index * (itemW + SEG_DIVIDER_W);
    const prox = 1 - Math.min(Math.abs(pillX.get() - itemStart) / itemW, 1);
    return { opacity: interpolate(prox, [0, 1], [0.55, 1]) };
  });
  return (
    <Pressable onPress={onPress} style={styles.segItem}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        {!!SEG_ICONS[label.toLowerCase()] && (
          <Animated.Text style={[{ fontSize: 13 }, iconAnim, iconColorAnim]}>{SEG_ICONS[label.toLowerCase()]}</Animated.Text>
        )}
        <Animated.Text style={[styles.segText, textAnim]}>{label}</Animated.Text>
      </View>
    </Pressable>
  );
}

// Hairline divider between segments — fades out when the gold pill is
// adjacent to either side of it.
function SegDivider({ hidden }: { hidden: boolean }) {
  const o = useSharedValue(hidden ? 0 : 1);
  useEffect(() => { o.set(withTiming(hidden ? 0 : 1, { duration: 180 })); }, [hidden, o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.get() }));
  return <Animated.View style={[styles.segDivider, anim]} />;
}

export function Segmented({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  const [w, setW] = useState(0);
  const ox = useSharedValue(0);
  const ow = useSharedValue(0);
  const ready = useSharedValue(0);
  const idx = Math.max(0, options.indexOf(value));

  useEffect(() => {
    if (!w) return;
    const itemW = (w - SEG_PAD * 2 - SEG_DIVIDER_W * (options.length - 1)) / options.length;
    ox.set(withSpring(SEG_PAD + idx * (itemW + SEG_DIVIDER_W), SEG_SLIDE));
    ow.set(withSpring(itemW, SEG_SLIDE));
    ready.set(withSpring(1, SPRING_SNAP));
  }, [idx, w, options.length, ox, ow, ready]);

  const pill = useAnimatedStyle(() => ({
    width: ow.get(),
    opacity: ready.get(),
    transform: [{ translateX: ox.get() }],
  }));

  return (
    <View style={styles.segWrap} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <Animated.View pointerEvents="none" style={[styles.segPill, pill]}><View style={styles.segPillSheen} /></Animated.View>
      {options.map((o, i) => {
        const active = o === value;
        return (
          <React.Fragment key={o}>
            {i > 0 && <SegDivider hidden={idx === i - 1 || idx === i} />}
            <SegItem label={o} active={active} index={i} pillX={ox} pillW={ow}
              onPress={() => { if (o !== value) { haptic.light(); onChange(o); } }} />
          </React.Fragment>
        );
      })}
    </View>
  );
}

// ---- header: logo + bell + avatar, university pill, segmented nav ----
let unisCache: Promise<any[]> | null = null;
function fetchUnis(): Promise<any[]> {
  if (!unisCache) {
    unisCache = api.get('/meta')
      .then((m) => m.universities ?? [])
      .catch(() => { unisCache = null; return []; });
  }
  return unisCache;
}

export function CampusPickerButton({ userUniversityId, style }: { userUniversityId?: number | null; style?: any }) {
  const campus = useCampus();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [unis, setUnis] = useState<any[] | null>(null);
  const [uniFilter, setUniFilter] = useState('');
  const campusName = campus.id === null ? 'All universities' : campus.name;
  const openPicker = () => {
    setPickerOpen(true);
    setUniFilter('');
    if (unis === null) { fetchUnis().then(setUnis); }
  };
  const pick = (id: number | null, name: string) => {
    setCampus(id, name);
    setPickerOpen(false);
  };
  const filteredUnis = (unis ?? []).filter((u) =>
    !uniFilter || u.name.toLowerCase().includes(uniFilter.trim().toLowerCase()));
  return (
    <>
      <Pressable
        style={[styles.uniPill, style]}
        onPress={openPicker}
        accessibilityRole="button"
        accessibilityLabel={`Change university. Currently showing ${campusName}`}
      >
        <Text style={styles.uniPillText} numberOfLines={1}>📍 {campusName}</Text>
        <Text style={[styles.uniPillChevron, { transform: [{ rotate: pickerOpen ? '180deg' : '0deg' }] }]}>▾</Text>
      </Pressable>

      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <View style={styles.sheetOverlay}>
          <BlurView intensity={24} tint="dark" pointerEvents="none" style={StyleSheet.absoluteFill} />
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPickerOpen(false)} />
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.grabber} />
            <Text style={styles.sheetTitle}>Choose a university</Text>
            <TextInput
              style={styles.sheetSearch}
              placeholder="Search universities…"
              placeholderTextColor="rgba(26,46,44,0.45)"
              value={uniFilter}
              onChangeText={setUniFilter}
              autoCorrect={false}
            />
            <FlatList
              data={filteredUnis}
              keyExtractor={(u) => String(u.id)}
              style={{ maxHeight: 380 }}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={
                <Pressable style={styles.uniRow} onPress={() => pick(null, 'All universities')}>
                  <Text style={styles.uniRowText}>All universities</Text>
                  {campus.id === null && <Text style={styles.uniRowCheck}>✓</Text>}
                </Pressable>
              }
              renderItem={({ item: u }) => (
                <Pressable style={styles.uniRow} onPress={() => pick(u.id, u.name)}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.uniRowText}>{u.name}</Text>
                    {userUniversityId === u.id && <Text style={styles.uniRowYours}>your campus</Text>}
                  </View>
                  {campus.id === u.id && <Text style={styles.uniRowCheck}>✓</Text>}
                </Pressable>
              )}
              ListEmptyComponent={
                <Text style={{ color: 'rgba(26,46,44,0.55)', textAlign: 'center', paddingVertical: 24 }}>
                  {unis === null ? 'Loading…' : 'No universities match.'}
                </Text>
              }
            />
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

export function Header({ user, uni, seg, onBell, scrollY, campusPicker = true, collapsible, floating }: {
  user?: { id?: number; name?: string; avatar?: string | null; university?: { name?: string } | null; university_id?: number | null } | null;
  uni?: string;
  seg?: { options: string[]; value: string; onChange: (v: string) => void };
  onBell?: () => void;
  scrollY?: SharedValue<number>;
  campusPicker?: boolean;
  /** Extra context that scrolls away with the campus/segment row. */
  collapsible?: React.ReactNode;
  /** Contextual controls that stay pinned below the primary row. */
  floating?: React.ReactNode;
}) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [sideOpen, setSideOpen] = useState(false);
  const subH = useSharedValue(0);
  const hasCollapsible = !!collapsible;

  // Collapse the campus/segment row plus any contextual chrome as the feed
  // scrolls. The header stays in flow, so shrinking it hands space back to the list.
  const subAnim = useAnimatedStyle(() => {
    if (!scrollY) return {};
    const collapseDistance = hasCollapsible ? Math.max(48, subH.get() * 0.65) : 48;
    const t = Math.min(Math.max(scrollY.get() / collapseDistance, 0), 1);
    return { height: subH.get() * (1 - t), opacity: 1 - t };
  });
  const rowAnim = useAnimatedStyle(() => {
    if (!scrollY) return {};
    const t = Math.min(Math.max(scrollY.get() / 64, 0), 1);
    return { transform: [{ scale: interpolate(t, [0, 1], [1, 0.96], 'clamp') }] };
  });
  return (
    <View style={styles.header}>
      <BlurView intensity={42} tint="default" pointerEvents="none" style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(11,61,58,0.78)' }]} />
      <Animated.View style={rowAnim}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => setSideOpen(true)} hitSlop={10} style={styles.burger} accessibilityLabel="Open menu">
          <Text style={styles.burgerTxt}>☰</Text>
        </Pressable>
        <Logo />
        <View style={{ flex: 1 }} />
        <Pressable onPress={onBell} hitSlop={10} style={{ marginRight: 14 }}>
          <Text style={{ fontSize: 20 }}>🔔</Text>
        </Pressable>
        <Pressable onPress={() => setMenuOpen(true)} hitSlop={8}>
          <Avatar uri={user?.avatar} name={user?.name} size={34} />
        </Pressable>
      </View>
      </Animated.View>
      {(campusPicker || seg || collapsible) && (
      <Animated.View style={[{ overflow: 'hidden' }, subAnim]}>
        {/* measure the inner wrapper, not the collapsing outer view — the
            outer starts at height 0, so measuring it would keep it at 0
            forever and the campus pill + segmented row would never show */}
        <View style={{ paddingTop: 12, paddingBottom: 12, gap: 12 }}
          onLayout={(e) => subH.set(e.nativeEvent.layout.height)}>
        {campusPicker && <CampusPickerButton userUniversityId={user?.university_id} />}
        {seg && <Segmented {...seg} />}
        {collapsible}
        </View>
      </Animated.View>
      )}
      {floating && (
        <View style={{ paddingTop: 10 }}>
          {floating}
        </View>
      )}

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <View style={styles.sheetOverlay}>
          <BlurView intensity={24} tint="dark" pointerEvents="none" style={StyleSheet.absoluteFill} />
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} />
          <Pressable style={[styles.sheet, { padding: 8 }]} onPress={(e) => e.stopPropagation()}>
            <View style={styles.grabber} />
            {!!user?.name && <Text style={styles.sheetTitle} numberOfLines={1}>{user.name}</Text>}
            {user?.id != null && (
              <Pressable style={styles.uniRow} onPress={() => { setMenuOpen(false); router.push(`/person/${user.id}`); }}>
                <Text style={{ fontSize: 18 }}>👤</Text>
                <Text style={styles.uniRowText}>View profile</Text>
              </Pressable>
            )}
            <Pressable style={styles.uniRow} onPress={() => { setMenuOpen(false); router.push('/(tabs)/profile'); }}>
              <Text style={{ fontSize: 18 }}>✏️</Text>
              <Text style={styles.uniRowText}>Edit profile</Text>
            </Pressable>
          </Pressable>
        </View>
      </Modal>

      <SideMenu visible={sideOpen} onClose={() => setSideOpen(false)} />
    </View>
  );
}

// ---- unverified-email banner ----
export function VerifyBanner({ email }: { email: string }) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const resend = async () => {
    if (busy) return;
    setBusy(true);
    try { await api.post('/email/verification-notification'); setSent(true); } catch {}
    finally { setBusy(false); }
  };
  return (
    <View style={styles.verifyWrap}>
      <Text style={styles.verifyText}>
        {sent
          ? `Verification link re-sent to ${email} — check your inbox (and spam folder).`
          : `Verify your email — we sent a link to ${email}. Check your inbox and spam folder.`}
      </Text>
      {!sent && (
        <Pressable onPress={resend} disabled={busy} hitSlop={8}>
          {busy ? <ActivityIndicator size="small" color={Colors.tealDeep} /> : <Text style={styles.verifyBtn}>Resend</Text>}
        </Pressable>
      )}
    </View>
  );
}

export function Empty({ text, cta }: { text: string; cta?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 60, gap: 10 }}>
      <View style={styles.emptyGlow}>
        <Text style={{ fontSize: 34 }}>🌵</Text>
      </View>
      <Text style={styles.emptyEyebrow}>NOTHING HERE YET</Text>
      <Text style={{ color: Colors.muted, fontSize: 14, textAlign: 'center' }}>{text}</Text>
      {cta && <PressableScale onPress={cta.onPress} style={styles.emptyCta}>
        <Text style={styles.emptyCtaText}>{cta.label}</Text>
      </PressableScale>}
    </View>
  );
}

// Pulsing cream block for feed skeletons — opacity breathes 0.4→1 on the UI
// thread, no JS timers.
export function Skeleton({ w = '100%', h = 16, r, style }: {
  w?: number | `${number}%` | 'auto'; h?: number; r?: number; style?: any;
}) {
  const o = useSharedValue(0.4);
  useEffect(() => {
    o.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }), -1, true));
  }, [o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.get() }));
  return (
    <Animated.View style={[{
      width: w as any, height: h, borderRadius: r ?? Radius.sm,
      backgroundColor: 'rgba(247,244,232,0.12)',
    }, anim, style]} />
  );
}

// Three cream-card silhouettes matching the feed card rhythm.
export function FeedSkeleton() {
  return (
    <View style={{ gap: 12 }}>
      {[0, 1, 2].map(i => (
        <View key={i} style={[styles.card, { padding: 0, overflow: 'hidden', gap: 0 }]}>
          <Skeleton h={180} r={0} />
          <View style={{ padding: 14, gap: 10 }}>
            <Skeleton h={16} w="70%" />
            <Skeleton h={12} w="45%" />
            <Skeleton h={12} w="55%" />
            <Skeleton h={30} w={110} r={Radius.pill} style={{ marginTop: 4 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

// Lightweight toast: `const { show: toast, node: toastNode } = useToast()` then render {toastNode}.
export function useToast() {
  const [msg, setMsg] = useState('');
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = (m: string) => {
    setMsg(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(''), 2000);
  };
  const node = msg ? (
    <View pointerEvents="none" style={styles.toastWrap}>
      <View style={styles.toast}><Text style={styles.toastText}>{msg}</Text></View>
    </View>
  ) : null;
  return { show, node };
}

const styles = StyleSheet.create({
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logoBadge: { backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: Colors.cream, fontWeight: '800', fontSize: 21, letterSpacing: 0.3 },
  btn: { borderRadius: Radius.pill, paddingVertical: 13, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontWeight: '800', fontSize: 15 },
  gBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.white, borderRadius: Radius.pill, paddingVertical: 13, paddingHorizontal: 20,
    borderWidth: 1, borderColor: 'rgba(26,46,44,0.14)',
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 },
    elevation: 2, gap: 10,
  },
  gIconWrap: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  gText: { color: '#1F1F1F', fontWeight: '600', fontSize: 15 },
  aBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#000', borderRadius: Radius.pill, paddingVertical: 13, paddingHorizontal: 20,
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 },
    elevation: 2, gap: 10,
  },
  aText: { color: Colors.cream, fontWeight: '600', fontSize: 15 },
  verifyWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(245,184,0,0.18)', borderWidth: 1, borderColor: 'rgba(245,184,0,0.45)',
    borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 10, marginHorizontal: 16, marginTop: 10,
  },
  verifyText: { flex: 1, color: Colors.cream, fontSize: 12.5, fontWeight: '600', lineHeight: 17 },
  verifyBtn: { color: Colors.gold, fontWeight: '800', fontSize: 13 },
  input: {
    backgroundColor: Colors.white, borderRadius: Radius.md, paddingHorizontal: 14,
    paddingVertical: 12, fontSize: 15, color: Colors.ink, borderWidth: 1, borderColor: Colors.line,
  },
  fieldLabel: { color: Colors.cream, fontWeight: '700', fontSize: 13, opacity: 0.9 },
  card: { backgroundColor: Colors.cream, borderRadius: Radius.lg, padding: 14, ...Shadows.card, borderWidth: Hairline, borderColor: 'rgba(26,46,44,0.06)' },
  segWrap: { flexDirection: 'row', position: 'relative', alignItems: 'center', backgroundColor: 'rgba(247,244,232,0.10)', borderWidth: 1, borderColor: 'rgba(247,244,232,0.15)', borderRadius: Radius.pill, padding: 4 },
  segDivider: { width: 1, alignSelf: 'stretch', marginVertical: 6, backgroundColor: 'rgba(247,244,232,0.20)' },
  segPill: { position: 'absolute', top: 4, bottom: 4, left: 0, borderRadius: Radius.pill, backgroundColor: Colors.gold, overflow: 'hidden', ...Shadows.glowGold },
  segPillSheen: { position: 'absolute', top: 1, left: 10, right: 10, height: 1, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.48)' },
  segItem: { flex: 1, paddingVertical: 8, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  segText: { color: 'rgba(247,244,232,0.7)', fontWeight: '700', fontSize: 13 },
  segTextOn: { color: Colors.ink },
  header: {
    paddingHorizontal: 16, paddingTop: 8,
    borderBottomWidth: Hairline, borderBottomColor: 'rgba(247,244,232,0.12)',
  },
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  burger: { marginRight: 10, width: 34, height: 34, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  burgerTxt: { color: Colors.cream, fontSize: 17, fontWeight: '800', marginTop: -2 },
  uniPill: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: 'rgba(247,244,232,0.12)', borderWidth: Hairline, borderColor: 'rgba(247,244,232,0.20)',
    borderRadius: Radius.pill, paddingHorizontal: 14, paddingVertical: 10,
  },
  uniPillText: { color: Colors.cream, fontSize: 13, fontWeight: '600', flex: 1 },
  uniPillChevron: { color: Colors.gold, fontSize: 14, fontWeight: '800' },
  sheetOverlay: {
    flex: 1, backgroundColor: 'rgba(11,61,58,0.35)', justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.cream, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg,
    padding: 20, paddingBottom: 34, gap: 12,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(247,244,232,0.35)', marginBottom: 6 },
  emptyGlow: {
    width: 88, height: 88, borderRadius: 44, backgroundColor: 'rgba(245,184,0,0.10)',
    alignItems: 'center', justifyContent: 'center',
    ...Shadows.glowGold,
  },
  emptyEyebrow: { color: 'rgba(247,244,232,0.55)', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  emptyCta: {
    marginTop: 6, backgroundColor: 'rgba(247,244,232,0.10)', borderRadius: Radius.pill,
    borderWidth: Hairline, borderColor: 'rgba(247,244,232,0.25)', paddingHorizontal: 20, paddingVertical: 10,
  },
  emptyCtaText: { color: Colors.cream, fontSize: 13.5, fontWeight: '800' },
  sheetTitle: { color: Colors.ink, fontSize: 18, fontWeight: '800' },
  sheetSearch: {
    backgroundColor: Colors.white, borderRadius: Radius.md, paddingHorizontal: 14,
    paddingVertical: 11, fontSize: 15, color: Colors.ink, borderWidth: 1, borderColor: Colors.line,
  },
  uniRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 13, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: Colors.line,
  },
  uniRowText: { color: Colors.ink, fontSize: 15, fontWeight: '700' },
  uniRowYours: { color: 'rgba(26,46,44,0.55)', fontSize: 11.5, fontWeight: '600', marginTop: 1 },
  uniRowCheck: { color: Colors.teal, fontSize: 16, fontWeight: '800' },
  toastWrap: {
    position: 'absolute', left: 0, right: 0, bottom: 28, alignItems: 'center',
  },
  toast: {
    backgroundColor: 'rgba(11,27,26,0.92)', borderRadius: Radius.pill,
    paddingHorizontal: 18, paddingVertical: 10, maxWidth: '85%',
  },
  toastText: { color: Colors.cream, fontSize: 13.5, fontWeight: '700', textAlign: 'center' },
});
