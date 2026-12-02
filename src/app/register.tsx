import { Link, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, Pressable, Modal, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { Button, GoogleButton, Input, Logo } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';

function Picker({ label, value, placeholder, options, onPick }: {
  label: string; value: string; placeholder: string;
  options: { id: number; name: string }[]; onPick: (o: { id: number; name: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <Pressable style={styles.picker} onPress={() => setOpen(true)}>
        <Text style={{ color: value ? Colors.ink : 'rgba(26,46,44,0.4)', fontSize: 15 }}>{value || placeholder}</Text>
        <Text style={{ color: Colors.teal, fontWeight: '800' }}>▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.modalBg} onPress={() => setOpen(false)}>
          <View style={styles.sheet}>
            <FlatList
              data={options}
              keyExtractor={o => String(o.id)}
              renderItem={({ item }) => (
                <Pressable style={styles.opt} onPress={() => { onPick(item); setOpen(false); }}>
                  <Text style={styles.optText}>{item.name}</Text>
                </Pressable>
              )}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

export default function Register() {
  const { register, googleLogin } = useAuth();
  const router = useRouter();
  const [meta, setMeta] = useState<{ universities: any[]; counties: any[] }>({ universities: [], counties: [] });
  const [f, setF] = useState({ name: '', email: '', password: '', password_confirmation: '', university_id: 0, campus_id: 0, county_id: 0, course: '', year_of_study: '' });
  const [uniName, setUniName] = useState(''); const [campName, setCampName] = useState(''); const [countyName, setCountyName] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [gbusy, setGbusy] = useState(false);

  useEffect(() => { api.get('/meta').then(setMeta).catch(() => {}); }, []);
  const uni = meta.universities.find(u => u.id === f.university_id);
  const campuses = uni?.campuses ?? [];

  const set = (k: string, v: any) => setF(p => ({ ...p, [k]: v }));
  const submit = async () => {
    if (busy) return; setBusy(true); setError('');
    try {
      await register({ ...f, email: f.email.trim().toLowerCase(), year_of_study: f.year_of_study ? +f.year_of_study : undefined, university_id: f.university_id || undefined, campus_id: f.campus_id || undefined, county_id: f.county_id || undefined });
      router.replace('/(tabs)/home');
    } catch (e) {
      setError(e instanceof ApiError ? e.firstError() : 'Sign up failed — check your connection.');
    } finally { setBusy(false); }
  };
  const google = async () => {
    if (gbusy) return;
    setGbusy(true);
    try {
      const r = await googleLogin();
      if (r !== 'cancel') router.replace('/(tabs)/profile');
    } catch { setError('Google sign-in failed — try again.'); }
    finally { setGbusy(false); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', marginTop: 16, marginBottom: 20 }}><Logo size={40} /></View>
          <View style={styles.card}>
            <Text style={styles.h1}>Join UniLife</Text>
            <Text style={styles.sub}>Your campus, your people</Text>
            {!!error && <Text style={styles.err}>{error}</Text>}
            <View style={{ gap: 10 }}>
              <View><Text style={styles.label}>Full name</Text><Input value={f.name} onChangeText={v => set('name', v)} /></View>
              <View><Text style={styles.label}>Email</Text><Input value={f.email} onChangeText={v => set('email', v)} autoCapitalize="none" keyboardType="email-address" /></View>
              <Picker label="University" value={uniName} placeholder="Pick your university" options={meta.universities}
                onPick={o => { setUniName(o.name); set('university_id', o.id); set('campus_id', 0); setCampName(''); }} />
              {campuses.length > 0 && <Picker label="Campus" value={campName} placeholder="Pick your campus" options={campuses} onPick={o => { setCampName(o.name); set('campus_id', o.id); }} />}
              <Picker label="Home county" value={countyName} placeholder="Pick your county" options={meta.counties} onPick={o => { setCountyName(o.name); set('county_id', o.id); }} />
              <View><Text style={styles.label}>Course</Text><Input value={f.course} onChangeText={v => set('course', v)} placeholder="e.g. BSc Computer Science" /></View>
              <View><Text style={styles.label}>Year of study</Text><Input value={f.year_of_study} onChangeText={v => set('year_of_study', v)} keyboardType="number-pad" placeholder="1–7" /></View>
              <View><Text style={styles.label}>Password</Text><Input value={f.password} onChangeText={v => set('password', v)} secureTextEntry /></View>
              <View><Text style={styles.label}>Confirm password</Text><Input value={f.password_confirmation} onChangeText={v => set('password_confirmation', v)} secureTextEntry /></View>
              <Button title="Create my account" onPress={submit} loading={busy} />
            </View>
            <View style={styles.sepRow}><View style={styles.sepLine} /><Text style={styles.sepText}>or</Text><View style={styles.sepLine} /></View>
            <GoogleButton onPress={google} loading={gbusy} />
            <Text style={styles.switchText}>Already on UniLife? <Link href="/login" style={styles.switchLink}>Log in</Link></Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  scroll: { padding: 20, paddingBottom: 40 },
  card: { backgroundColor: Colors.cream, borderRadius: Radius.lg + 4, padding: 22 },
  h1: { fontSize: 22, fontWeight: '800', color: Colors.ink, textAlign: 'center' },
  sub: { fontSize: 13, color: 'rgba(26,46,44,0.6)', textAlign: 'center', marginBottom: 16 },
  label: { fontSize: 12, fontWeight: '700', color: Colors.ink, marginBottom: 5 },
  err: { color: Colors.danger, fontSize: 13, fontWeight: '600', marginBottom: 10, textAlign: 'center' },
  picker: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: Colors.white, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: Colors.line },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: Colors.cream, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '70%', paddingVertical: 10 },
  opt: { paddingVertical: 14, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: Colors.line },
  optText: { fontSize: 15, color: Colors.ink, fontWeight: '600' },
  sepRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 14 },
  sepLine: { flex: 1, height: 1, backgroundColor: 'rgba(26,46,44,0.15)' },
  sepText: { color: 'rgba(26,46,44,0.5)', fontSize: 12, fontWeight: '600' },
  switchText: { textAlign: 'center', marginTop: 14, fontSize: 13, color: 'rgba(26,46,44,0.6)' },
  switchLink: { color: Colors.teal, fontWeight: '800' },
});
