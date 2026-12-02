// Deep-link landing for unilife://verified — the email-verification success
// page bounces the user here after marking their email verified.
import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { Button, Logo } from '@/components/ui';
import { Colors } from '@/constants/theme';

export default function Verified() {
  const { user, refresh } = useAuth();
  const router = useRouter();

  useEffect(() => { refresh(); }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.wrap}>
        <Logo size={40} />
        <Text style={styles.emoji}>✅</Text>
        <Text style={styles.h1}>Email verified!</Text>
        <Text style={styles.sub}>Your UniLife account is confirmed. Karibu.</Text>
        <Button title="Continue" onPress={() => router.replace(user ? '/(tabs)/home' : '/login')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 30 },
  emoji: { fontSize: 52, marginTop: 20 },
  h1: { color: Colors.cream, fontSize: 24, fontWeight: '800' },
  sub: { color: Colors.muted, fontSize: 14, textAlign: 'center', marginBottom: 10 },
});
