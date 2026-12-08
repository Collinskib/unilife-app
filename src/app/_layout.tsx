import { Stack, usePathname, useRouter, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AuthProvider, useAuth } from '@/lib/auth';
import { setupNotificationResponses } from '@/lib/notifications';
import { setActivePathname } from '@/lib/inAppMessages';
import { maybePromptStoreUpdate } from '@/lib/storeUpdate';
import InAppMessageToast from '@/components/InAppMessageToast';
import { Colors } from '@/constants/theme';

WebBrowser.maybeCompleteAuthSession();

function Guard() {
  const { user, ready } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    const onAuthScreen = segments[0] === 'login' || segments[0] === 'register';
    const onPublicScreen = onAuthScreen || segments[0] === 'auth';
    if (!user && !onPublicScreen) router.replace('/login');
    else if (user && onAuthScreen) router.replace('/(tabs)/home');
  }, [user, ready, segments, router]);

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

function NotificationSurface() {
  const pathname = usePathname();
  useEffect(() => {
    setActivePathname(pathname);
  }, [pathname]);
  return <InAppMessageToast />;
}

export default function RootLayout() {
  useEffect(() => {
    const cleanupNotifications = setupNotificationResponses();
    maybePromptStoreUpdate();
    return cleanupNotifications;
  }, []);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthProvider>
        <StatusBar barStyle="light-content" />
        <Guard />
        <NotificationSurface />
      </AuthProvider>
    </GestureHandlerRootView>
  );
}
