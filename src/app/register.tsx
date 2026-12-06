import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, Modal, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { pickImageAsset } from '@/lib/pickImage';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { Button, GoogleButton, Input } from '@/components/ui';
import CircleCrop from '@/components/CircleCrop';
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

const STEPS = [
  { key: 'account', label: 'Account' },
  { key: 'campus', label: 'Campus' },
  { key: 'photo', label: 'Photo' },
  { key: 'bio', label: 'Bio' },
] as const;

const HEADINGS: Record<string, { eyebrow: string; title: string; sub: string }> = {
  account: { eyebrow: "Let's get started", title: 'Create your account', sub: 'Set up your UniLife login details. You can complete your campus profile in the next steps.' },
  campus: { eyebrow: 'Make it your campus', title: 'Find your campus', sub: 'Choose your university and county so we can help you discover the right campus community.' },
  photo: { eyebrow: 'Put a face to your name', title: 'Add a profile photo', sub: 'Upload a clear photo so other students can recognise you. You can skip this and add one later.' },
  bio: { eyebrow: 'A little about you', title: 'Tell us about yourself', sub: 'Add a few details to help people with similar interests find and connect with you.' },
};

export default function Register() {
  const { register, googleLogin } = useAuth();
  const router = useRouter();
  const [meta, setMeta] = useState<{ universities: any[]; counties: any[] }>({ universities: [], counties: [] });
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ name: '', email: '', password: '', password_confirmation: '', university_id: 0, campus_id: 0, county_id: 0, course: '', year_of_study: '', gender: '', phone: '', bio: '' });
  const [uniName, setUniName] = useState(''); const [campName, setCampName] = useState(''); const [countyName, setCountyName] = useState('');
  const [photo, setPhoto] = useState<{ uri: string; b64?: string } | null>(null);
  const [cropUri, setCropUri] = useState<string | null>(null);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [gbusy, setGbusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const drift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    api.get('/meta').then(setMeta).catch(() => {});
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(drift, { toValue: 1, duration: 7000, useNativeDriver: true }),
      Animated.timing(drift, { toValue: 0, duration: 7000, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, []);
  const uni = meta.universities.find(u => u.id === f.university_id);
  const campuses = uni?.campuses ?? [];
  const cur = STEPS[step];
  const h = HEADINGS[cur.key];

  const set = (k: string, v: any) => setF(p => ({ ...p, [k]: v }));

  const stepError = (): string => {
    if (cur.key === 'account') {
      if (!f.name.trim()) return 'Please enter your full name.';
      if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return 'Please enter a valid email address.';
      if (f.password.length < 8) return 'Your password must be at least 8 characters.';
      if (f.password !== f.password_confirmation) return 'Passwords do not match.';
    }
    if (cur.key === 'campus') {
      if (!f.university_id) return 'Please select your institution.';
      if (!f.county_id) return 'Please select your county.';
    }
    if (cur.key === 'bio') {
      if (!f.course.trim()) return 'Please enter your course of study.';
      if (!f.year_of_study) return 'Please select your year of study.';
    }
    return '';
  };

  const next = () => {
    const e = stepError();
    if (e) { setError(e); return; }
    setError(''); setStep(s => Math.min(s + 1, STEPS.length - 1));
  };
  const back = () => { setError(''); setStep(s => Math.max(s - 1, 0)); };

  const pickPhoto = async () => {
    const a = await pickImageAsset('library');
    if (a) setCropUri(a.uri);
  };
  const onPhotoCropped = (r: { uri: string; b64?: string }) => {
    setPhoto(r);
    setCropUri(null);
  };

  const submit = async () => {
    const e = stepError();
    if (e) { setError(e); setStep(3); return; }
    if (busy) return; setBusy(true); setError('');
    try {
      await register({
        name: f.name.trim(), email: f.email.trim().toLowerCase(), password: f.password, password_confirmation: f.password_confirmation,
        university_id: f.university_id || undefined,
        campus_id: f.campus_id || undefined,
        county_id: f.county_id || undefined,
        course: f.course.trim() || undefined,
        year_of_study: f.year_of_study ? +f.year_of_study : undefined,
      });
      // Bio/gender/avatar aren't part of /register — patch the fresh profile.
      const patch: Record<string, any> = {};
      if (f.gender) patch.gender = f.gender;
      if (f.phone.trim()) patch.phone = f.phone.trim();
      if (f.bio.trim()) patch.bio = f.bio.trim();
      if (photo?.b64) patch.avatar_b64 = photo.b64;
      if (Object.keys(patch).length) await api.patch('/me', patch).catch(() => {});
      router.replace('/(tabs)/home');
    } catch (err) {
      setError(err instanceof ApiError ? err.firstError() : 'Sign up failed — check your connection.');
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

  const genders = ['Female', 'Male', 'Rather not say'];

  return (
    <SafeAreaView style={styles.safe}>
      <Animated.View pointerEvents="none" style={[styles.blob, styles.blobGold, {
        transform: [{ translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [0, 36] }) },
                    { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [0, -24] }) }],
      }]} />
      <Animated.View pointerEvents="none" style={[styles.blob, styles.blobTeal, {
        transform: [{ translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [0, -44] }) },
                    { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [0, 30] }) }],
      }]} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {/* Brand header */}
          <View style={styles.brand}>
            <Text style={styles.brandName}>UniLife</Text>
          </View>

          {/* Wizard card */}
          <View style={styles.card}>
            <View style={styles.toplineRow}>
              <Text style={styles.topline}>Step {step + 1} of {STEPS.length} · {cur.label}</Text>
            </View>

            {/* bubble stepper */}
            <View style={styles.stepper}>
              {STEPS.map((s, i) => (
                <React.Fragment key={s.key}>
                  {i > 0 && <View style={[styles.stepLine, step > i && styles.stepLineOn]} />}
                  <View style={styles.stepCol}>
                    <View style={[styles.bubble, step === i && styles.bubbleActive, step > i && styles.bubbleDone]}>
                      <Text style={[styles.bubbleText, (step === i || step > i) && styles.bubbleTextOn]}>{step > i ? '✓' : i + 1}</Text>
                    </View>
                    <Text style={[styles.stepLabel, (step === i || step > i) && styles.stepLabelOn]}>{s.label}</Text>
                  </View>
                </React.Fragment>
              ))}
            </View>

            {!!error && <Text style={styles.err}>{error}</Text>}

            <Text style={styles.eyebrow}>{h.eyebrow}</Text>
            <Text style={styles.heading}>{h.title}</Text>
            <Text style={styles.sub}>{h.sub}</Text>

            {cur.key === 'account' && (
              <View style={{ gap: 12 }}>
                <View><Text style={styles.label}>Full name *</Text><Input value={f.name} onChangeText={v => set('name', v)} placeholder="e.g. Jane Wanjiru" /></View>
                <View><Text style={styles.label}>Email address *</Text><Input value={f.email} onChangeText={v => set('email', v)} autoCapitalize="none" keyboardType="email-address" placeholder="you@student.ac.ke" /></View>
                <View>
                  <Text style={styles.label}>Password *</Text>
                  <View style={styles.passWrap}>
                    <TextInput
                      value={f.password} onChangeText={v => set('password', v)}
                      secureTextEntry={!showPw} placeholder="Create a password"
                      autoCapitalize="none" style={styles.passInput}
                    />
                    <Pressable onPress={() => setShowPw(s => !s)} style={styles.passToggle}>
                      <Text style={styles.passToggleText}>{showPw ? 'Hide' : 'Show'}</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.fieldHint}>Use at least 8 characters.</Text>
                </View>
                <View><Text style={styles.label}>Confirm password *</Text><Input value={f.password_confirmation} onChangeText={v => set('password_confirmation', v)} secureTextEntry={!showPw} placeholder="Repeat your password" /></View>

                <View style={styles.sepRow}><View style={styles.sepLine} /><Text style={styles.sepText}>or</Text><View style={styles.sepLine} /></View>
                <GoogleButton onPress={google} loading={gbusy} />
              </View>
            )}

            {cur.key === 'campus' && (
              <View style={{ gap: 12 }}>
                <Picker label="University / Institution *" value={uniName} placeholder="Select your institution" options={meta.universities}
                  onPick={o => { setUniName(o.name); set('university_id', o.id); set('campus_id', 0); setCampName(''); }} />
                {campuses.length > 0 && <Picker label="Campus" value={campName} placeholder="Pick your campus" options={campuses} onPick={o => { setCampName(o.name); set('campus_id', o.id); }} />}
                <Picker label="County *" value={countyName} placeholder="Select your county" options={meta.counties} onPick={o => { setCountyName(o.name); set('county_id', o.id); }} />
              </View>
            )}

            {cur.key === 'photo' && (
              <View style={{ alignItems: 'center', gap: 12, paddingVertical: 8 }}>
                {cropUri ? (
                  <CircleCrop uri={cropUri} onDone={onPhotoCropped} onRetake={pickPhoto} />
                ) : (
                  <>
                    <Pressable onPress={pickPhoto} style={styles.photoBtn}>
                      {photo
                        ? <Image source={{ uri: photo.uri }} style={styles.photoImg} />
                        : <Text style={{ fontSize: 44 }}>📷</Text>}
                    </Pressable>
                    <Text style={styles.photoHint}>{photo ? 'Tap to change photo' : 'Choose a photo'}</Text>
                    <Text style={styles.photoSkip}>JPG or PNG · Drag to reposition · slider to zoom · Change later in your profile</Text>
                  </>
                )}
              </View>
            )}

            {cur.key === 'bio' && (
              <View style={{ gap: 12 }}>
                <View><Text style={styles.label}>Course of study *</Text><Input value={f.course} onChangeText={v => set('course', v)} placeholder="e.g. BSc Computer Science" /></View>
                <View>
                  <Text style={styles.label}>Year of study *</Text>
                  <View style={styles.chipRow}>
                    {[1, 2, 3, 4, 5, 6, 7].map(y => (
                      <Pressable key={y} onPress={() => set('year_of_study', String(y))} style={[styles.chip, f.year_of_study === String(y) && styles.chipOn]}>
                        <Text style={[styles.chipText, f.year_of_study === String(y) && styles.chipTextOn]}>Year {y}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
                <View>
                  <Text style={styles.label}>Gender (optional)</Text>
                  <View style={styles.chipRow}>
                    {genders.map(g => (
                      <Pressable key={g} onPress={() => set('gender', f.gender === g ? '' : g)} style={[styles.chip, f.gender === g && styles.chipOn]}>
                        <Text style={[styles.chipText, f.gender === g && styles.chipTextOn]}>{g}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
                <View>
                  <Text style={styles.label}>Phone (optional)</Text>
                  <Input value={f.phone} onChangeText={v => set('phone', v)} keyboardType="phone-pad" placeholder="07XX XXX XXX" />
                </View>
                <View>
                  <Text style={styles.label}>Short bio</Text>
                  <TextInput
                    value={f.bio} onChangeText={v => set('bio', v)} maxLength={220}
                    multiline placeholder="Tell us about your interests, what you study, or what you enjoy doing on campus..."
                    style={styles.bioInput}
                  />
                  <Text style={styles.fieldHint}>{f.bio.length}/220 characters</Text>
                </View>
              </View>
            )}

            <View style={styles.navRow}>
              {step > 0 && <Pressable onPress={back} style={styles.navBack}><Text style={styles.navBackText}>← Back</Text></Pressable>}
              {step < STEPS.length - 1
                ? <View style={{ flex: 1 }}><Button title="Continue" onPress={next} /></View>
                : <View style={{ flex: 1 }}><Button title="Finish profile" onPress={submit} loading={busy} /></View>}
            </View>

            <Pressable onPress={() => router.push('/login')} style={styles.loginLink}>
              <Text style={styles.loginLinkText}>Already have an account? <Text style={styles.loginLinkBold}>Log in</Text></Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  blob: { position: 'absolute', borderRadius: 999 },
  blobGold: { width: 240, height: 240, backgroundColor: 'rgba(245,189,0,0.16)', top: -60, right: -70 },
  blobTeal: { width: 300, height: 300, backgroundColor: 'rgba(255,255,255,0.08)', bottom: -120, left: -110 },
  scroll: { padding: 16, paddingBottom: 48 },
  brand: { backgroundColor: Colors.teal, borderRadius: Radius.lg + 8, paddingVertical: 14, paddingHorizontal: 22, marginBottom: 16, alignItems: 'center' },
  brandName: { color: '#fff', fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  card: { backgroundColor: Colors.cream, borderRadius: Radius.lg + 8, padding: 22 },
  toplineRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, gap: 10 },
  topline: { fontSize: 13, fontWeight: '700', color: 'rgba(26,46,44,0.55)', flexShrink: 1 },
  loginLink: { alignItems: 'center', marginTop: 16 },
  loginLinkText: { fontSize: 13, color: 'rgba(26,46,44,0.6)' },
  loginLinkBold: { color: Colors.teal, fontWeight: '800' },
  stepper: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 22 },
  stepLine: { flex: 1, height: 3, borderRadius: 2, backgroundColor: '#d8e2dd', marginTop: 17 },
  stepLineOn: { backgroundColor: '#087565' },
  stepCol: { alignItems: 'center', width: 52 },
  bubble: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: '#a8bbb4', backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center' },
  bubbleActive: { backgroundColor: '#00564b', borderColor: '#00564b' },
  bubbleDone: { backgroundColor: '#00564b', borderColor: '#00564b' },
  bubbleText: { fontSize: 14, fontWeight: '800', color: '#64766f' },
  bubbleTextOn: { color: '#fff' },
  stepLabel: { fontSize: 10, fontWeight: '700', color: '#7a8984', marginTop: 6 },
  stepLabelOn: { color: '#0b3d3a' },
  eyebrow: { color: '#087565', fontSize: 12, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 8 },
  heading: { fontSize: 26, fontWeight: '800', color: '#102d28', letterSpacing: -0.8, marginBottom: 8 },
  sub: { fontSize: 14, color: 'rgba(26,46,44,0.6)', lineHeight: 20, marginBottom: 20 },
  label: { fontSize: 13, fontWeight: '700', color: '#24423b', marginBottom: 6 },
  fieldHint: { fontSize: 11, color: 'rgba(26,46,44,0.5)', marginTop: 4 },
  err: { color: Colors.danger, fontSize: 13, fontWeight: '600', marginBottom: 10, textAlign: 'center' },
  passWrap: { position: 'relative', justifyContent: 'center' },
  passInput: { backgroundColor: Colors.white, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1.5, borderColor: '#cbd8d3', fontSize: 15, color: Colors.ink, paddingRight: 60 },
  passToggle: { position: 'absolute', right: 8, paddingHorizontal: 8, paddingVertical: 8 },
  passToggleText: { color: '#087565', fontWeight: '800', fontSize: 13 },
  picker: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: Colors.white, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1.5, borderColor: '#cbd8d3' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: Colors.cream, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '70%', paddingVertical: 10 },
  opt: { paddingVertical: 14, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: Colors.line },
  optText: { fontSize: 15, color: Colors.ink, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.pill, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.line },
  chipOn: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  chipText: { fontSize: 13, fontWeight: '700', color: Colors.ink },
  chipTextOn: { color: Colors.tealDeep },
  photoBtn: { width: 170, height: 170, borderRadius: 85, backgroundColor: '#dcebe3', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 4, borderColor: Colors.gold },
  photoImg: { width: '100%', height: '100%' },
  photoHint: { fontSize: 15, fontWeight: '800', color: '#00564b', textDecorationLine: 'underline' },
  photoSkip: { fontSize: 12, color: 'rgba(26,46,44,0.55)' },
  bioInput: { backgroundColor: Colors.white, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1.5, borderColor: '#cbd8d3', fontSize: 15, color: Colors.ink, minHeight: 96, textAlignVertical: 'top', lineHeight: 20 },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 20 },
  navBack: { paddingHorizontal: 6, paddingVertical: 12 },
  navBackText: { fontSize: 14, fontWeight: '700', color: 'rgba(26,46,44,0.6)' },
  sepRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18, marginBottom: 4 },
  sepLine: { flex: 1, height: 1, backgroundColor: 'rgba(26,46,44,0.15)' },
  sepText: { color: 'rgba(26,46,44,0.5)', fontSize: 12, fontWeight: '600' },
});
