import { useRouter, usePathname, useGlobalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { useAuth } from '@/lib/auth';
import { useCampus } from '@/lib/campus';
import { Colors } from '@/constants/theme';

type Item = { label: string; icon: string; href: string; params?: Record<string, string> };

const NAV: Item[] = [
  { label: 'Home', icon: '🏠', href: '/(tabs)/home' },
  { label: 'Events', icon: '🎉', href: '/(tabs)/home', params: { seg: 'Events' } },
  { label: 'People', icon: '👥', href: '/(tabs)/home', params: { seg: 'People' } },
  { label: 'Marketplace', icon: '🛍️', href: '/(tabs)/home', params: { seg: 'Sell', sell: 'product' } },
  { label: 'Housing', icon: '🏘️', href: '/(tabs)/home', params: { seg: 'Sell', sell: 'housing' } },
  { label: 'Services', icon: '🧰', href: '/(tabs)/home', params: { seg: 'Sell', sell: 'service' } },
  { label: 'Study', icon: '📚', href: '/(tabs)/study' },
  { label: 'My Plans', icon: '🗓️', href: '/(tabs)/plans' },
  { label: 'Messages', icon: '💬', href: '/(tabs)/chats' },
  { label: 'Clubs & Societies', icon: '🎊', href: '/(tabs)/home', params: { seg: 'Events', cat: 'Clubs & Societies' } },
  { label: 'Notifications', icon: '🔔', href: '/notifications' },
];

const BOTTOM: Item[] = [
  { label: 'My University', icon: '🎓', href: '/(tabs)/profile' },
  { label: 'Settings', icon: '⚙️', href: '/(tabs)/profile' },
  { label: 'Help & Support', icon: '❓', href: '/help' },
];

function hrefOf(it: Item) {
  if (!it.params) return it.href;
  const q = new URLSearchParams(it.params).toString();
  return `${it.href}?${q}`;
}

export default function SideMenu({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const params = useGlobalSearchParams<Record<string, string>>();
  const { user, logout } = useAuth();
  const campus = useCampus();
  const [progress] = useState(() => new Animated.Value(0));
  const [rowVals] = useState(() => [...NAV, ...BOTTOM].map(() => new Animated.Value(0)));

  useEffect(() => {
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 240 : 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    Animated.stagger(visible ? 22 : 0, rowVals.map((v) =>
      Animated.timing(v, { toValue: visible ? 1 : 0, duration: visible ? 200 : 120, useNativeDriver: true })
    )).start();
  }, [visible, progress, rowVals]);

  const slide = { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-320, 0] }) }] };
  const fade = { opacity: progress.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0.4, 1] }) };

  const isActive = (it: Item) => {
    const [path] = it.href.split('?');
    if (pathname !== path) return false;
    if (!it.params) return pathname !== '/(tabs)/home' || (!params.seg && !params.cat);
    return Object.entries(it.params).every(([k, v]) => params[k] === v);
  };

  const go = (it: Item) => {
    onClose();
    // Defer so the drawer finishes closing before navigation.
    setTimeout(() => {
      if (it.href === '/help') {
        WebBrowser.openBrowserAsync('https://unilife.co.ke/help');
      } else {
        router.push(hrefOf(it) as any);
      }
    }, 120);
  };

  const doLogout = () => {
    onClose();
    logout().finally(() => router.replace('/login'));
  };

  const row = (it: Item, i: number) => {
    const active = isActive(it);
    const rv = rowVals[i];
    const rowAnim = {
      opacity: rv.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
      transform: [{ translateX: rv.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] }) }],
    };
    return (
      <Animated.View key={it.label} style={rowAnim}>
        <Pressable onPress={() => go(it)} style={[s.row, active && s.rowActive]}>
          <Text style={s.rowIcon}>{it.icon}</Text>
          <Text style={[s.rowLabel, active && s.rowLabelActive]} numberOfLines={1}>{it.label}</Text>
        </Pressable>
      </Animated.View>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={s.wrap}>
        <Animated.View style={[s.backdrop, fade]}>
          <BlurView intensity={35} tint="dark" style={StyleSheet.absoluteFill} />
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>
        <Animated.View style={[s.drawer, slide, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
          <View style={s.brandRow}>
            <Text style={s.brandIcon}>🎓</Text>
            <Text style={s.brand}>UniLife</Text>
            <Pressable onPress={onClose} hitSlop={12} style={{ marginLeft: 'auto' }}>
              <Text style={s.close}>✕</Text>
            </Pressable>
          </View>

          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8 }}>
            {NAV.map(row)}
            <View style={s.divider} />
            {BOTTOM.map((it, i) => row(it, NAV.length + i))}
          </ScrollView>

          <View style={s.userCard}>
            {user?.avatar
              ? <Image source={{ uri: user.avatar }} style={s.userAvatar} />
              : <View style={[s.userAvatar, s.userAvatarFallback]}><Text style={{ color: '#fff', fontWeight: '800' }}>{(user?.name ?? '?')[0]}</Text></View>}
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={s.userName} numberOfLines={1}>{user?.name ?? 'Student'}</Text>
              <Text style={s.userUni} numberOfLines={1}>{campus.id === null ? 'All universities' : campus.name}</Text>
            </View>
            <Pressable onPress={doLogout} hitSlop={8}>
              <Text style={s.logout}>Log out</Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, flexDirection: 'row' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(4,20,18,0.55)' },
  drawer: {
    width: 300, maxWidth: '84%',
    backgroundColor: '#00302B',
    borderRightWidth: 1, borderRightColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 12,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 10 },
  brandIcon: { fontSize: 26 },
  brand: { color: '#fff', fontSize: 24, fontWeight: '800', marginLeft: 8, letterSpacing: -0.5 },
  close: { color: Colors.muted, fontSize: 18, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', height: 48, borderRadius: 13, paddingHorizontal: 12, marginBottom: 2 },
  rowActive: { backgroundColor: Colors.gold },
  rowIcon: { fontSize: 18, width: 30 },
  rowLabel: { color: '#f2fbf7', fontSize: 15, fontWeight: '600' },
  rowLabelActive: { color: '#142c24', fontWeight: '800' },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.1)', marginVertical: 8 },
  userCard: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14,
    padding: 12, marginTop: 8,
  },
  userAvatar: { width: 40, height: 40, borderRadius: 20 },
  userAvatarFallback: { backgroundColor: Colors.tealLight, alignItems: 'center', justifyContent: 'center' },
  userName: { color: '#fff', fontSize: 14, fontWeight: '800' },
  userUni: { color: Colors.muted, fontSize: 11.5, marginTop: 1 },
  logout: { color: Colors.gold, fontSize: 13, fontWeight: '800' },
});
