import React, { useEffect, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Radius } from '@/constants/theme';

export type AttachOption = {
  icon: string;
  label: string;
  bg: string;
  fg?: string;
  onPress: () => void;
};

// WhatsApp-style attachment sheet: dimmed backdrop + bottom panel with a row
// of circular icon shortcuts. Slides up on open, fades out on close.
export default function AttachSheet({ visible, onClose, options }: {
  visible: boolean;
  onClose: () => void;
  options: AttachOption[];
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
    transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [520, 0] }) }],
    paddingBottom: 16 + insets.bottom,
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={s.wrap}>
        <Animated.View style={[s.backdrop, backdrop]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>
        <Animated.View style={[s.sheet, sheet]}>
          <View style={s.handle} />
          <View style={s.row}>
            {options.map((o) => (
              <Pressable
                key={o.label}
                style={({ pressed }) => [s.item, pressed && { transform: [{ scale: 0.94 }] }]}
                onPress={() => { onClose(); o.onPress(); }}
              >
                <View style={[s.circle, { backgroundColor: o.bg }]}>
                  <Text style={[s.icon, o.fg ? { color: o.fg } : null]}>{o.icon}</Text>
                </View>
                <Text style={s.label} numberOfLines={1}>{o.label}</Text>
              </Pressable>
            ))}
          </View>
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
    paddingTop: 10,
    paddingHorizontal: 18,
  },
  handle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: 'rgba(26,46,44,0.2)', marginBottom: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-around' },
  item: { alignItems: 'center', gap: 8, minWidth: 64 },
  circle: {
    width: 58, height: 58, borderRadius: 29,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  icon: { fontSize: 24 },
  label: { fontSize: 11.5, fontWeight: '700', color: Colors.ink },
});
