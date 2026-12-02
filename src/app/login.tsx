import { Link, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { Button, GoogleButton, Input, Logo } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';

export default function Login() {
  const { login, googleLogin } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [gbusy, setGbusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await login(email.trim().toLowerCase(), password);
      router.replace('/(tabs)/home');
    } catch (e) {
      setError(e instanceof ApiError ? e.firstError() : 'Login failed — check your connection.');
    } finally { setBusy(false); }
  };

  const google = async () => {
    if (gbusy) return;
    setGbusy(true);
    try {
      const r = await googleLogin();
      if (r === 'ok') router.replace('/(tabs)/home');
      else if (r === 'new') router.replace('/(tabs)/profile');
    } catch { setError('Google sign-in failed — try again.'); }
    finally { setGbusy(false); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', marginTop: 30, marginBottom: 30 }}>
            <Logo size={44} />
            <Text style={styles.tagline}>Connect. Discover. Belong.</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.h1}>Welcome back</Text>
            <Text style={styles.sub}>Log in to your campus life</Text>
            {!!error && <Text style={styles.err}>{error}</Text>}
            <View style={{ gap: 12 }}>
              <View>
                <Text style={styles.label}>Email</Text>
                <Input value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
              </View>
              <View>
                <Text style={styles.label}>Password</Text>
                <Input value={password} onChangeText={setPassword} secureTextEntry />
              </View>
              <Button title="Log in" onPress={submit} loading={busy} />
            </View>
            <View style={styles.sepRow}>
              <View style={styles.sepLine} /><Text style={styles.sepText}>or</Text><View style={styles.sepLine} />
            </View>
            <GoogleButton onPress={google} loading={gbusy} />
            <Text style={styles.switchText}>
              New here? <Link href="/register" style={styles.switchLink}>Create an account</Link>
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  scroll: { padding: 20, paddingBottom: 40 },
  tagline: { color: Colors.muted, marginTop: 8, fontSize: 13, letterSpacing: 0.4 },
  card: { backgroundColor: Colors.cream, borderRadius: Radius.lg + 4, padding: 22 },
  h1: { fontSize: 22, fontWeight: '800', color: Colors.ink, textAlign: 'center' },
  sub: { fontSize: 13, color: 'rgba(26,46,44,0.6)', textAlign: 'center', marginBottom: 18 },
  label: { fontSize: 12, fontWeight: '700', color: Colors.ink, marginBottom: 5 },
  err: { color: Colors.danger, fontSize: 13, fontWeight: '600', marginBottom: 10, textAlign: 'center' },
  sepRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 16 },
  sepLine: { flex: 1, height: 1, backgroundColor: 'rgba(26,46,44,0.15)' },
  sepText: { color: 'rgba(26,46,44,0.5)', fontSize: 12, fontWeight: '600' },
  switchText: { textAlign: 'center', marginTop: 16, fontSize: 13, color: 'rgba(26,46,44,0.6)' },
  switchLink: { color: Colors.teal, fontWeight: '800' },
});
