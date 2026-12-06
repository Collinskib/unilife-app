import { Tabs } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, {
  interpolate, useAnimatedStyle, useSharedValue, withSpring,
} from 'react-native-reanimated';
import { haptic, SPRING_SNAP } from '@/components/motion';
import { Colors, Shadows } from '@/constants/theme';

const GLYPHS: Record<string, string> = {
  home: '🏠', study: '📚', plans: '🗓️', chats: '💬', profile: '👤',
};
const LABELS: Record<string, string> = {
  home: 'Home', study: 'Study', plans: 'Plans', chats: 'Chats', profile: 'Profile',
};

// Active-tab dot — springs in with a tiny overshoot when its tab gains focus.
function ActiveDot({ active }: { active: boolean }) {
  const t = useSharedValue(active ? 1 : 0);
  React.useEffect(() => {
    t.set(withSpring(active ? 1 : 0, SPRING_SNAP));
  }, [active, t]);
  const anim = useAnimatedStyle(() => ({
    opacity: t.get(),
    transform: [{ scale: interpolate(t.get(), [0, 1], [0.4, 1]) }],
  }));
  return <Animated.View style={[s.dot, anim]} />;
}

// Icon bounce — scale pops 1 → 1.12 on focus, settles back on blur.
function TabGlyph({ routeName, focused }: { routeName: string; focused: boolean }) {
  const s = useSharedValue(focused ? 1 : 0);
  React.useEffect(() => {
    s.set(withSpring(focused ? 1 : 0, SPRING_SNAP));
  }, [focused, s]);
  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(s.get(), [0, 1], [1, 1.14]) }],
  }));
  return (
    <Animated.Text style={[{ fontSize: 21 }, anim]}>
      {GLYPHS[routeName] ?? '•'}
    </Animated.Text>
  );
}

// expo-router doesn't re-export BottomTabBarProps through its exports map,
// so the bar's props are typed structurally — the shape matches what
// @react-navigation/bottom-tabs passes to a custom tabBar.
type TabBarProps = {
  state: { index: number; routes: { key: string; name: string; params?: object }[] };
  descriptors: Record<string, { options: any }>;
  emitter: { emit: (event: any) => any };
  navigateToTab: (routeKey: string) => void;
  insets: { bottom: number };
};

function FloatingTabBar({ state, descriptors, emitter, navigateToTab, insets }: TabBarProps) {
  return (
    <View style={[s.barWrap, { paddingBottom: Math.max(insets.bottom, 10) + 8 }]}>
      <View style={s.pill}>
        <BlurView intensity={55} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={s.row}>
          {state.routes.map((route, i) => {
            const { options } = descriptors[route.key];
            const focused = state.index === i;
            const onPress = () => {
              const event = emitter.emit({
                type: 'tabPress', target: route.key, canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) {
                haptic.selection();
                navigateToTab(route.key);
              }
            };
            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
                style={s.tab}
                accessibilityRole="button"
                accessibilityState={focused ? { selected: true } : {}}
                accessibilityLabel={options.tabBarAccessibilityLabel ?? LABELS[route.name] ?? route.name}
              >
                {options.tabBarIcon?.({ focused, color: focused ? Colors.gold : Colors.muted, size: 24 }) ?? (
                  <TabGlyph routeName={route.name} focused={focused} />
                )}
                <Text style={[s.label, focused && s.labelActive]} numberOfLines={1}>
                  {LABELS[route.name] ?? route.name}
                </Text>
                <ActiveDot active={focused} />
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          elevation: 0,
          shadowOpacity: 0,
        },
      }}
    >
      <Tabs.Screen name="home" />
      <Tabs.Screen name="study" />
      <Tabs.Screen name="plans" />
      <Tabs.Screen name="chats" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}

const s = StyleSheet.create({
  barWrap: {
    paddingHorizontal: 14,
    paddingTop: 6,
  },
  pill: {
    borderRadius: 30,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(247,244,232,0.18)',
    ...Shadows.card,
  },
  row: { flexDirection: 'row', paddingVertical: 8, paddingHorizontal: 6 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 4, gap: 2 },
  label: { fontSize: 10.5, fontWeight: '700', color: Colors.muted },
  labelActive: { color: Colors.gold },
  dot: {
    width: 4, height: 4, borderRadius: 2, marginTop: 1,
    backgroundColor: Colors.gold,
    ...Shadows.glowGold,
  },
});
