import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/theme';

function TabIcon({ glyph, focused }: { glyph: string; focused: boolean }) {
  return <Text style={{ fontSize: 21, opacity: focused ? 1 : 0.55 }}>{glyph}</Text>;
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: Colors.tealDeep,
          borderTopColor: 'rgba(247,244,232,0.12)',
          height: 64 + insets.bottom,
          paddingBottom: 8 + insets.bottom,
          paddingTop: 6,
        },
        tabBarActiveTintColor: Colors.gold,
        tabBarInactiveTintColor: Colors.muted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
      }}
    >
      <Tabs.Screen name="home" options={{ title: 'Home', tabBarIcon: p => <TabIcon glyph="🏠" focused={p.focused} /> }} />
      <Tabs.Screen name="study" options={{ title: 'Study', tabBarIcon: p => <TabIcon glyph="📚" focused={p.focused} /> }} />
      <Tabs.Screen name="plans" options={{ title: 'Plans', tabBarIcon: p => <TabIcon glyph="🗓️" focused={p.focused} /> }} />
      <Tabs.Screen name="chats" options={{ title: 'Chats', tabBarIcon: p => <TabIcon glyph="💬" focused={p.focused} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: p => <TabIcon glyph="👤" focused={p.focused} /> }} />
    </Tabs>
  );
}
