// Deep-link landing for the Google OAuth flow (unilife://auth?token=… or
// exp://…/--/auth?token=… in Expo Go). When the auth-session browser intercepts
// the redirect, googleLogin() reads the token from the resolved URL and this
// screen never sees it. When the OS delivers the deep link instead (common on
// Android), expo-router lands here — consume the token params ourselves.
import { Redirect, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { setToken } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Colors } from '@/constants/theme';

export default function AuthRedirect() {
  const { user, ready, refresh } = useAuth();
  const params = useLocalSearchParams<{ token?: string; new?: string }>();
  const [consumed, setConsumed] = useState(false);
  const handled = useRef(false);

  useEffect(() => {
    const token = params.token;
    if (!token || handled.current) return;
    handled.current = true;
    (async () => {
      try {
        await setToken(token);
        await refresh();
      } finally {
        setConsumed(true);
      }
    })();
  }, [params.token, refresh]);

  const pending = !!params.token && !consumed;
  if (!ready || pending) {
    return (
      <View style={{ flex: 1, backgroundColor: Colors.teal, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={Colors.gold} size="large" />
      </View>
    );
  }
  if (params.token) {
    return <Redirect href={params.new ? '/(tabs)/profile' : '/(tabs)/home'} />;
  }
  return <Redirect href={user ? '/(tabs)/home' : '/login'} />;
}
