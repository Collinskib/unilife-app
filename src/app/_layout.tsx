import { Stack, useRouter, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { AuthProvider, useAuth } from '@/lib/auth';
import { setupNotificationResponses } from '@/lib/push';
import { maybePromptStoreUpdate } from '@/lib/storeUpdate';
import { Colors } from '@/constants/theme';

WebBrowser.maybeCompleteAuthSession();

function Guard() {
  const { user, ready } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    const onAuthScreen = segments[0] === 'login' || segments[0] === 'register';
    if (!user && !onAuthScreen) router.replace('/login');
    else if (user && onAuthScreen) router.replace('/(tabs)/home');
  }, [user, ready, segments]);

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.teal } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="event/[id]" />
      <Stack.Screen name="person/[id]" />
      <Stack.Screen name="listing/[id]" />
      <Stack.Screen name="chat/[id]" />
      <Stack.Screen name="event-chat/[id]" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="verified" />
      <Stack.Screen name="auth" />
    </Stack>
  );
}

export default function RootLayout() {
  useEffect(() => {
    setupNotificationResponses();
    maybePromptStoreUpdate();
  }, []);
  return (
    <AuthProvider>
      <StatusBar barStyle="light-content" />
      <Guard />
    </AuthProvider>
  );
}
