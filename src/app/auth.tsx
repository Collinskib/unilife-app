// Deep-link landing for the Google OAuth flow (unilife://auth?token=…).
// WebBrowser.openAuthSessionAsync intercepts this URL and hands the token to
// login.tsx — this stub exists only so expo-router doesn't show a not-found
// screen if the link also triggers navigation.
import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '@/lib/auth';
import { Colors } from '@/constants/theme';

export default function AuthRedirect() {
  const { user, ready } = useAuth();
  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: Colors.teal, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={Colors.gold} size="large" />
      </View>
    );
  }
  return <Redirect href={user ? '/(tabs)/home' : '/login'} />;
}
