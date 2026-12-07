import { Tabs } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  interpolate, interpolateColor, useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { haptic, SPRING_SNAP } from '@/components/motion';
import { Colors, Shadows } from '@/constants/theme';

// Heroicons stroke paths — identical to the web bottom nav in
// resources/views/layouts/app.blade.php so both platforms read as one product.
const ICONS: Record<string, string> = {
  home: 'm2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75',
  study: 'M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25',
  chats: 'M8.625 12a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H8.25m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H12m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 0 1-2.555-.337A5.972 5.972 0 0 1 5.41 20.97a5.969 5.969 0 0 1-.474-.065 4.48 4.48 0 0 0 .978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25Z',
  profile: 'M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z',
};
const AnimatedPath = Animated.createAnimatedComponent(Path);
const LABELS: Record<string, string> = {
  home: 'Home', study: 'Study', chats: 'Messages', profile: 'Profile',
};
const INACTIVE = 'rgba(247,244,232,0.6)';

// Active-tab dot — springs in from scale 0 with a soft gold glow.
function ActiveDot({ active }: { active: boolean }) {
  const t = useSharedValue(active ? 1 : 0);
  React.useEffect(() => {
    t.set(withSpring(active ? 1 : 0, SPRING_SNAP));
  }, [active, t]);
  const anim = useAnimatedStyle(() => ({
    opacity: t.get(),
    transform: [{ scale: interpolate(t.get(), [0, 1], [0, 1]) }],
  }));
  return <Animated.View style={[s.dot, anim]} />;
}

// Icon — web-matching Heroicon stroke; scales to 1.15x on focus and the
// stroke itself interpolates muted cream -> gold.
function TabGlyph({ routeName, focused }: { routeName: string; focused: boolean }) {
  const s = useSharedValue(focused ? 1 : 0);
  React.useEffect(() => {
    s.set(withSpring(focused ? 1 : 0, SPRING_SNAP));
  }, [focused, s]);
  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(s.get(), [0, 1], [1, 1.15]) }],
  }));
  const strokeProps = useAnimatedProps(() => ({
    stroke: interpolateColor(s.get(), [0, 1], [INACTIVE, Colors.gold]),
  }));
  return (
    <Animated.View style={anim}>
      <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
        <AnimatedPath
          d={ICONS[routeName] ?? ''}
          animatedProps={strokeProps}
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  );
}

// Label — color interpolates muted cream → gold as the tab gains focus.
function TabLabel({ label, focused }: { label: string; focused: boolean }) {
  const t = useSharedValue(focused ? 1 : 0);
  React.useEffect(() => {
    t.set(withSpring(focused ? 1 : 0, SPRING_SNAP));
  }, [focused, t]);
  const anim = useAnimatedStyle(() => ({
    color: interpolateColor(t.get(), [0, 1], [INACTIVE, Colors.gold]),
  }));
  return <Animated.Text style={[s.label, anim]} numberOfLines={1}>{label}</Animated.Text>;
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

function FlatTabBar({ state, descriptors, emitter, navigateToTab, insets }: TabBarProps) {
  return (
    <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {state.routes.map((route, i) => {
        const { options } = descriptors[route.key];
        const focused = state.index === i;
        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress', target: route.key, canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) {
            haptic.light();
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
            {options.tabBarIcon?.({ focused, color: focused ? Colors.gold : INACTIVE, size: 24 }) ?? (
              <TabGlyph routeName={route.name} focused={focused} />
            )}
            <TabLabel label={LABELS[route.name] ?? route.name} focused={focused} />
            <ActiveDot active={focused} />
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FlatTabBar {...props} />}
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
      <Tabs.Screen name="chats" />
      <Tabs.Screen name="profile" />
      {/* plans stays a valid route (side menu deep-links to it) but is hidden
          from the tab bar — the reference bar has exactly 4 tabs */}
      <Tabs.Screen name="plans" options={{ href: null }} />
    </Tabs>
  );
}

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: Colors.tealDeep,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(247,244,232,0.10)',
    paddingTop: 8,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 4, gap: 2 },
  label: { fontSize: 10.5, fontWeight: '700' },
  dot: {
    width: 4, height: 4, borderRadius: 2, marginTop: 1,
    backgroundColor: Colors.gold,
    ...Shadows.glowGold,
  },
});
