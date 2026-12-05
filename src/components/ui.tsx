import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator, FlatList, Image, Modal, Pressable, StyleSheet, Text,
  TextInput, TextInputProps, View,
} from 'react-native';
import { api } from '@/lib/api';
import { setCampus, useCampus } from '@/lib/campus';
import { Colors, Radius } from '@/constants/theme';

// ---- logo ----
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <View style={styles.logoRow}>
      <View style={[styles.logoBadge, { width: size + 6, height: size + 6, borderRadius: 11 }]}>
        <Text style={{ fontSize: size * 0.62 }}>🎓</Text>
      </View>
      <Text style={styles.logoText}>Uni<Text style={{ color: Colors.gold }}>Life</Text></Text>
    </View>
  );
}

// ---- avatar ----
export function Avatar({ uri, name, size = 44 }: { uri?: string | null; name?: string; size?: number }) {
  const initials = (name ?? '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: Colors.tealDeep, fontWeight: '800', fontSize: size * 0.36 }}>{initials}</Text>
    </View>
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
        small && { paddingVertical: 7, paddingHorizontal: 14 },
        pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
        (disabled || loading) && { opacity: 0.55 },
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={fg} /> : <Text style={[styles.btnText, { color: fg }, small && { fontSize: 13 }]}>{title}</Text>}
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

// ---- segmented control (Events | People | Sell) ----
export function Segmented({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <View style={styles.segWrap}>
      {options.map(o => {
        const active = o === value;
        return (
          <Pressable key={o} onPress={() => onChange(o)} style={[styles.segItem, active && styles.segItemOn]}>
            <Text style={[styles.segText, active && styles.segTextOn]}>{o}</Text>
          </Pressable>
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

export function Header({ user, uni, seg, onBell }: {
  user?: { id?: number; name?: string; avatar?: string | null; university?: { name?: string } | null; university_id?: number | null } | null;
  uni?: string;
  seg?: { options: string[]; value: string; onChange: (v: string) => void };
  onBell?: () => void;
}) {
  const campus = useCampus();
  const router = useRouter();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [unis, setUnis] = useState<any[] | null>(null);
  const [uniFilter, setUniFilter] = useState('');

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
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <Logo />
        <View style={{ flex: 1 }} />
        <Pressable onPress={onBell} hitSlop={10} style={{ marginRight: 14 }}>
          <Text style={{ fontSize: 20 }}>🔔</Text>
        </Pressable>
        <Pressable onPress={() => setMenuOpen(true)} hitSlop={8}>
          <Avatar uri={user?.avatar} name={user?.name} size={34} />
        </Pressable>
      </View>
      <Pressable style={styles.uniPill} onPress={openPicker}>
        <Text style={styles.uniPillText} numberOfLines={1}>📍 {campus.id === null ? 'All universities' : campus.name}</Text>
        <Text style={styles.uniPillChevron}>▾</Text>
      </Pressable>
      {seg && <Segmented {...seg} />}

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.sheetOverlay} onPress={() => setMenuOpen(false)}>
          <Pressable style={[styles.sheet, { padding: 8 }]} onPress={(e) => e.stopPropagation()}>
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
        </Pressable>
      </Modal>

      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={styles.sheetOverlay} onPress={() => setPickerOpen(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.sheetTitle}>Browse a campus</Text>
            <TextInput
              style={styles.sheetSearch}
              placeholder="Search universities…"
              placeholderTextColor={Colors.muted}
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
                    {user?.university_id === u.id && <Text style={styles.uniRowYours}>your campus</Text>}
                  </View>
                  {campus.id === u.id && <Text style={styles.uniRowCheck}>✓</Text>}
                </Pressable>
              )}
              ListEmptyComponent={
                <Text style={{ color: Colors.muted, textAlign: 'center', paddingVertical: 24 }}>
                  {unis === null ? 'Loading…' : 'No universities match.'}
                </Text>
              }
            />
          </Pressable>
        </Pressable>
      </Modal>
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

export function Empty({ text }: { text: string }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 60, gap: 8 }}>
      <Text style={{ fontSize: 34 }}>🌵</Text>
      <Text style={{ color: Colors.muted, fontSize: 14, textAlign: 'center' }}>{text}</Text>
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
  card: { backgroundColor: Colors.cream, borderRadius: Radius.lg, padding: 14 },
  segWrap: { flexDirection: 'row', gap: 8 },
  segItem: {
    flex: 1, paddingVertical: 9, borderRadius: Radius.pill, alignItems: 'center',
    backgroundColor: 'rgba(247,244,232,0.10)', borderWidth: 1, borderColor: 'rgba(247,244,232,0.18)',
  },
  segItemOn: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  segText: { color: Colors.muted, fontWeight: '700', fontSize: 13 },
  segTextOn: { color: Colors.tealDeep },
  header: { paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  uniPill: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: 'rgba(247,244,232,0.10)', borderWidth: 1, borderColor: 'rgba(247,244,232,0.18)',
    borderRadius: Radius.pill, paddingHorizontal: 14, paddingVertical: 10,
  },
  uniPillText: { color: Colors.cream, fontSize: 13, fontWeight: '600', flex: 1 },
  uniPillChevron: { color: Colors.gold, fontSize: 14, fontWeight: '800' },
  sheetOverlay: {
    flex: 1, backgroundColor: 'rgba(11,61,58,0.6)', justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.cream, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg,
    padding: 20, paddingBottom: 34, gap: 12,
  },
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
  uniRowYours: { color: Colors.muted, fontSize: 11.5, fontWeight: '600', marginTop: 1 },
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
