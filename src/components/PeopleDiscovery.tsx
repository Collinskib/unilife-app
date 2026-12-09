import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextInput, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, {
  interpolate, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue,
  withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { Button, Input } from '@/components/ui';
import { haptic, PressableScale, EASE_OUT } from '@/components/motion';
import { Colors, Radius, Shadows } from '@/constants/theme';

export function interestTags(value?: string | null, limit = 3): string[] {
  return (value ?? '')
    .split(/[,;•|]/)
    .map(x => x.trim())
    .filter(Boolean)
    .slice(0, limit);
}

export function PresenceDot({ style }: { style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    pulse.set(withRepeat(withTiming(1.22, { duration: 900, easing: EASE_OUT }), -1, true));
  }, [pulse, reduced]);
  const anim = useAnimatedStyle(() => ({
    opacity: reduced ? 1 : interpolate(pulse.get(), [1, 1.22], [0.95, 0.62]),
    transform: [{ scale: reduced ? 1 : pulse.get() }],
  }));
  return <Animated.View style={[styles.presenceDot, anim, style]} />;
}

export function InterestTags({ value, compact = false, limit = 3 }: {
  value?: string | null; compact?: boolean; limit?: number;
}) {
  const tags = interestTags(value, limit);
  if (!tags.length) return null;
  return (
    <View style={[styles.tagsRow, compact && { gap: 4 }]}>
      {tags.map(tag => (
        <View key={tag} style={[styles.tagPill, compact && styles.tagPillCompact]}>
          <Text numberOfLines={1} style={[styles.tagText, compact && styles.tagTextCompact]}>{tag}</Text>
        </View>
      ))}
    </View>
  );
}

export function WaveButton({ sent, busy, onPress, compact = false }: {
  sent: boolean; busy: boolean; onPress: () => void; compact?: boolean;
}) {
  const rotate = useSharedValue(0);
  const anim = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotate.get()}deg` }] }));
  const press = () => {
    rotate.set(withSequence(
      withTiming(-18, { duration: 70, easing: EASE_OUT }),
      withTiming(16, { duration: 80, easing: EASE_OUT }),
      withTiming(0, { duration: 100, easing: EASE_OUT }),
    ));
    onPress();
  };
  return (
    <PressableScale onPress={press} disabled={busy || sent} style={[styles.waveBtn, compact && styles.waveBtnCompact, sent && styles.waveBtnSent]}>
      <Animated.Text style={[{ fontSize: compact ? 12 : 14 }, anim]}>{sent ? '✓' : '👋'}</Animated.Text>
      <Text style={[styles.waveText, compact && styles.waveTextCompact, sent && styles.waveTextSent]}>
        {busy ? 'Sending…' : sent ? 'Sent' : 'Wave'}
      </Text>
    </PressableScale>
  );
}

export function EdgeFadeScroll({ children, contentContainerStyle, style }: {
  children: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.edgeWrap, style]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.edgeContent, contentContainerStyle]}>
        {children}
      </ScrollView>
      <LinearGradient pointerEvents="none" colors={[Colors.teal, 'rgba(11,61,58,0)']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.fadeLeft} />
      <LinearGradient pointerEvents="none" colors={['rgba(11,61,58,0)', Colors.teal]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.fadeRight} />
    </View>
  );
}

function SearchGlyph() {
  return (
    <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
      <Circle cx={11} cy={11} r={7} stroke={Colors.gold} strokeWidth={2.2} />
      <Path d="m16.2 16.2 4.3 4.3" stroke={Colors.gold} strokeWidth={2.2} strokeLinecap="round" />
    </Svg>
  );
}

export function GlassSearchBar({ value, onChange, onSubmit, onClear, placeholder }: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
  placeholder: string;
}) {
  const reduced = useReducedMotion();
  const focus = useSharedValue(0);
  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(focus.get(), [0, 1], [1, reduced ? 1 : 1.02]) }],
    backgroundColor: interpolateColor(focus.get(), [0, 1], ['rgba(247,244,232,0.10)', 'rgba(247,244,232,0.18)']),
  }));
  return (
    <Animated.View style={[styles.searchShell, anim]}>
      <BlurView intensity={18} tint="dark" pointerEvents="none" style={StyleSheet.absoluteFill} />
      <SearchGlyph />
      <TextInput
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        onFocus={() => { haptic.selection(); focus.set(withTiming(1, { duration: 150, easing: EASE_OUT })); }}
        onBlur={() => focus.set(withTiming(0, { duration: 150, easing: EASE_OUT }))}
        placeholder={placeholder}
        placeholderTextColor="rgba(247,244,232,0.48)"
        returnKeyType="search"
        autoCorrect={false}
        style={styles.searchInput}
      />
      {!!value && (
        <Pressable onPress={onClear} hitSlop={10} style={styles.clearBtn} accessibilityLabel="Clear search">
          <Text style={styles.clearText}>×</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

function FilterGlyph() {
  return (
    <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
      <Path d="M4 7h16M6 12h12M9 17h6" stroke={Colors.tealDeep} strokeWidth={2.1} strokeLinecap="round" />
      <Circle cx={9} cy={7} r={2.2} fill={Colors.tealDeep} />
      <Circle cx={15} cy={12} r={2.2} fill={Colors.tealDeep} />
      <Circle cx={11} cy={17} r={2.2} fill={Colors.tealDeep} />
    </Svg>
  );
}

export function FilterFab({ onPress, progress }: { onPress: () => void; progress: SharedValue<number> }) {
  const reduced = useReducedMotion();
  const anim = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 1], [0.55, 1]),
    transform: [{ scale: interpolate(progress.get(), [0, 1], [reduced ? 1 : 0.85, 1]) }],
  }));
  return (
    <Animated.View style={[styles.fabWrap, anim]}>
      <PressableScale onPress={onPress} style={styles.fab} accessibilityLabel="Filter people">
        <FilterGlyph />
      </PressableScale>
    </Animated.View>
  );
}

export function PeopleFilterSheet({ visible, onClose, course, setCourse, year, setYear, onApply, onReset }: {
  visible: boolean;
  onClose: () => void;
  course: string;
  setCourse: (value: string) => void;
  year: string | null;
  setYear: (value: string | null) => void;
  onApply: () => void;
  onReset: () => void;
}) {
  const [draftCourse, setDraftCourse] = useState(course);
  const [draftYear, setDraftYear] = useState<string | null>(year);
  const apply = () => {
    setCourse(draftCourse.trim());
    setYear(draftYear);
    onApply();
  };
  const reset = () => {
    setDraftCourse('');
    setDraftYear(null);
    setCourse('');
    setYear(null);
    onReset();
  };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <BlurView intensity={24} tint="dark" pointerEvents="none" style={StyleSheet.absoluteFill} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.grabber} />
          <Text style={styles.sheetTitle}>Filter people</Text>
          <Text style={styles.sheetHint}>Narrow discovery by course or year of study.</Text>
          <Input placeholder="Course — e.g. Computer Science" value={draftCourse} onChangeText={setDraftCourse} autoCorrect={false} />
          <Text style={styles.yearLabel}>Year of study</Text>
          <View style={styles.yearRow}>
            {['1', '2', '3', '4', '5', '6'].map(y => (
              <Pressable key={y} onPress={() => { haptic.selection(); setDraftYear(draftYear === y ? null : y); }} style={[styles.yearChip, draftYear === y && styles.yearChipOn]}>
                <Text style={[styles.yearChipText, draftYear === y && styles.yearChipTextOn]}>Year {y}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.sheetActions}>
            <Pressable onPress={reset} hitSlop={8} style={styles.resetBtn}><Text style={styles.resetText}>Reset</Text></Pressable>
            <Button title="Apply filters" small onPress={apply} />
          </View>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  presenceDot: {
    width: 12, height: 12, borderRadius: 6, backgroundColor: '#4ADE80',
    borderWidth: 2, borderColor: Colors.tealDeep,
  },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tagPill: {
    maxWidth: 120, backgroundColor: Colors.teal, borderRadius: Radius.pill,
    borderWidth: 1, borderColor: 'rgba(247,244,232,0.24)', paddingHorizontal: 8, paddingVertical: 4,
  },
  tagPillCompact: { paddingHorizontal: 7, paddingVertical: 3, maxWidth: 92 },
  tagText: { color: Colors.cream, fontSize: 10.5, fontWeight: '800' },
  tagTextCompact: { fontSize: 9.5 },
  waveBtn: {
    minHeight: 36, borderRadius: Radius.pill, paddingHorizontal: 12,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    backgroundColor: 'rgba(11,61,58,0.07)', borderWidth: 1, borderColor: 'rgba(11,61,58,0.12)',
  },
  waveBtnCompact: { minHeight: 34, paddingHorizontal: 10 },
  waveBtnSent: { backgroundColor: Colors.teal, borderColor: Colors.teal },
  waveText: { color: Colors.tealDeep, fontSize: 12, fontWeight: '800' },
  waveTextCompact: { fontSize: 11 },
  waveTextSent: { color: Colors.gold },
  edgeWrap: { position: 'relative', marginHorizontal: -16 },
  edgeContent: { paddingHorizontal: 16, paddingRight: 28 },
  fadeLeft: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 28 },
  fadeRight: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 34 },
  searchShell: {
    minHeight: 48, borderRadius: Radius.pill, borderWidth: 1, borderColor: 'rgba(247,244,232,0.16)',
    flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 15, paddingRight: 8,
    overflow: 'hidden',
  },
  searchInput: { flex: 1, color: Colors.cream, fontSize: 14.5, fontWeight: '600', paddingVertical: 10 },
  clearBtn: {
    width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(247,244,232,0.12)',
  },
  clearText: { color: Colors.cream, fontSize: 18, fontWeight: '700', marginTop: -2 },
  fabWrap: { position: 'absolute', right: 16, bottom: 18, zIndex: 20 },
  fab: {
    width: 56, height: 56, borderRadius: 28, backgroundColor: Colors.gold,
    alignItems: 'center', justifyContent: 'center', ...Shadows.glowGold,
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.45)',
  },
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(8,48,46,0.35)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: Colors.cream, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 20, paddingBottom: 34, gap: 13,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(26,46,44,0.18)', marginBottom: 2 },
  sheetTitle: { color: Colors.ink, fontSize: 20, fontWeight: '900' },
  sheetHint: { color: 'rgba(26,46,44,0.58)', fontSize: 13, fontWeight: '600', marginTop: -8 },
  yearLabel: { color: Colors.ink, fontSize: 13, fontWeight: '800' },
  yearRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  yearChip: {
    borderRadius: Radius.pill, borderWidth: 1, borderColor: 'rgba(11,61,58,0.15)',
    backgroundColor: 'rgba(11,61,58,0.06)', paddingHorizontal: 12, paddingVertical: 8,
  },
  yearChipOn: { backgroundColor: Colors.teal, borderColor: Colors.teal },
  yearChipText: { color: Colors.ink, fontSize: 12, fontWeight: '800' },
  yearChipTextOn: { color: Colors.gold },
  sheetActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  resetBtn: { paddingHorizontal: 12, paddingVertical: 10 },
  resetText: { color: 'rgba(26,46,44,0.62)', fontWeight: '800', fontSize: 13 },
});
