import React, { useEffect, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Radius } from '@/constants/theme';

export type MenuItem = {
  label: string;
  icon?: string;
  destructive?: boolean;
  onPress: () => void;
};

// WhatsApp/iOS-style action sheet: bottom panel with titled rows and a Cancel
// pill. Replaces Alert.alert for menus — Android alerts silently drop the 4th
// button (often Cancel) and can't be dismissed by tapping outside.
export default function MenuSheet({ visible, onClose, title, subtitle, items, cancelLabel = 'Cancel' }: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  items: MenuItem[];
  cancelLabel?: string;
}) {
  const insets = useSafeAreaInsets();
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 220 : 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [visible, progress]);

  const backdrop = { opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }) };
  const sheet = {
    transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [800, 0] }) }],
    paddingBottom: 10 + insets.bottom,
  };

  const pick = (fn: () => void) => { onClose(); fn(); };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={s.wrap}>
        <Animated.View style={[s.backdrop, backdrop]}>
          <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>
        <Animated.View style={[s.sheet, sheet]}>
          <View style={s.grabber} />
          {(title || subtitle) && (
            <View style={s.head}>
              {!!title && <Text style={s.title} numberOfLines={1}>{title}</Text>}
              {!!subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
            </View>
          )}
          <View style={s.list}>
            {items.map((it) => (
              <Pressable
                key={it.label}
                style={({ pressed }) => [s.row, pressed && { backgroundColor: 'rgba(11,61,58,0.06)' }]}
                onPress={() => pick(it.onPress)}
              >
                {!!it.icon && <Text style={s.rowIcon}>{it.icon}</Text>}
                <Text style={[s.rowLabel, it.destructive && { color: Colors.danger }]}>{it.label}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            style={({ pressed }) => [s.cancel, pressed && { opacity: 0.85 }]}
            onPress={onClose}
          >
            <Text style={s.cancelTxt}>{cancelLabel}</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(8,48,46,0.55)' },
  sheet: {
    backgroundColor: Colors.cream,
    borderTopLeftRadius: Radius.lg + 4,
    borderTopRightRadius: Radius.lg + 4,
    paddingTop: 8,
  },
  grabber: {
    alignSelf: 'center', width: 40, height: 4, borderRadius: 2,
    backgroundColor: 'rgba(26,46,44,0.25)', marginBottom: 8,
  },
  head: { alignItems: 'center', paddingVertical: 12, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: Colors.line },
  title: { fontSize: 15, fontWeight: '800', color: Colors.ink },
  subtitle: { fontSize: 12.5, color: 'rgba(26,46,44,0.6)', marginTop: 3, textAlign: 'center' },
  list: { paddingVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 22 },
  rowIcon: { fontSize: 17, width: 24, textAlign: 'center' },
  rowLabel: { fontSize: 15.5, fontWeight: '600', color: Colors.ink },
  cancel: {
    marginTop: 6, marginHorizontal: 14, alignItems: 'center',
    backgroundColor: '#fff', borderRadius: Radius.md, paddingVertical: 13,
    borderWidth: 1, borderColor: Colors.line,
  },
  cancelTxt: { fontSize: 15.5, fontWeight: '700', color: Colors.teal },
});
