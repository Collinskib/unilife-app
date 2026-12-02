import React, { useState } from 'react';
import {
  ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput,
  TextInputProps, View,
} from 'react-native';
import { api } from '@/lib/api';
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
export function Header({ user, uni, seg, onBell }: {
  user?: { name?: string; avatar?: string | null; university?: { name?: string } | null } | null;
  uni?: string;
  seg?: { options: string[]; value: string; onChange: (v: string) => void };
  onBell?: () => void;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <Logo />
        <View style={{ flex: 1 }} />
        <Pressable onPress={onBell} hitSlop={10} style={{ marginRight: 14 }}>
          <Text style={{ fontSize: 20 }}>🔔</Text>
        </Pressable>
        <Avatar uri={user?.avatar} name={user?.name} size={34} />
      </View>
      <View style={styles.uniPill}>
        <Text style={styles.uniPillText} numberOfLines={1}>📍 {uni || user?.university?.name || 'All universities'}</Text>
        <Text style={styles.uniPillChevron}>▾</Text>
      </View>
      {seg && <Segmented {...seg} />}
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
});
