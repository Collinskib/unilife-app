import React, { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { useSharedValue } from 'react-native-reanimated';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { useCampus } from '@/lib/campus';
import { Avatar, Button, Card, Empty, Header, Input, Segmented } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';

export default function Study() {
  const { user } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState('Groups');
  const [data, setData] = useState<{ groups: any[]; questions: any[]; partners: any[] }>({ groups: [], questions: [], partners: [] });
  const [q, setQ] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [nf, setNf] = useState({ name: '', course: '', subject: '', description: '' });
  const [isPublic, setIsPublic] = useState(true);
  const [showPubInfo, setShowPubInfo] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showAsk, setShowAsk] = useState(false);
  const [asking, setAsking] = useState(false);
  const [aq, setAq] = useState({ title: '', body: '', course: '', subject: '' });
  const scrollY = useSharedValue(0);
  const campus = useCampus();
  const insets = useSafeAreaInsets();

  const load = async (search = q) => {
    try {
      const p = new URLSearchParams();
      if (search) p.set('q', search);
      p.set('scope', 'all');
      if (campus.id !== null) p.set('university_id', String(campus.id));
      setData(await api.get(`/study?${p.toString()}`));
    } catch {}
  };
  useEffect(() => { load(); }, [campus.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const toggleJoin = async (g: any) => {
    const r = await api.post(`/study-groups/${g.id}/join`);
    setData(d => ({ ...d, groups: d.groups.map(x => x.id === g.id ? { ...x, joined: r.joined, members_count: x.members_count + (r.joined ? 1 : -1) } : x) }));
  };
  const createGroup = async () => {
    if (!nf.name.trim() || creating) return;
    setCreating(true);
    try {
      await api.post('/study-groups', {
        name: nf.name.trim(), course: nf.course.trim() || undefined,
        subject: nf.subject.trim() || undefined, description: nf.description.trim() || undefined,
        university_id: (user as any)?.university?.id ?? undefined,
        is_public: isPublic,
      });
      setShowNew(false); setNf({ name: '', course: '', subject: '', description: '' }); setIsPublic(true);
      await load();
    } catch (e) {
      Alert.alert('Could not create group', e instanceof ApiError ? e.firstError() : 'Try again.');
    } finally { setCreating(false); }
  };
  const askQuestion = async () => {
    if (!aq.title.trim() || !aq.body.trim() || asking) return;
    setAsking(true);
    try {
      const r = await api.post('/study/questions', {
        title: aq.title.trim(), body: aq.body.trim(),
        course: aq.course.trim() || undefined,
        subject: aq.subject.trim() || undefined,
      });
      setData(d => ({ ...d, questions: [r.question, ...d.questions] }));
      setShowAsk(false); setAq({ title: '', body: '', course: '', subject: '' });
    } catch (e) {
      Alert.alert('Could not post question', e instanceof ApiError ? e.firstError() : 'Try again.');
    } finally { setAsking(false); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Header user={user} scrollY={scrollY} />
      <ScrollView style={{ flex: 1 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.gold} />} onScroll={(e) => scrollY.set(e.nativeEvent.contentOffset.y)} scrollEventThrottle={16} contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Text style={styles.title}>Study</Text>
        <View style={styles.campusBar}>
          <Text style={styles.campusBarTxt} numberOfLines={1}>
            📍 Showing: <Text style={styles.campusBarName}>{campus.id === null ? 'All universities' : campus.name}</Text>
          </Text>
          <Text style={styles.campusBarHint}>change with the pill at the top</Text>
        </View>
        <View style={styles.searchRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Input placeholder="Search groups & questions…" value={q} onChangeText={setQ} onSubmitEditing={() => load(q)} returnKeyType="search" />
          </View>
          <Button title="Go" small onPress={() => load(q)} />
        </View>
        <Segmented options={['Groups', 'Q&A', 'Partners']} value={tab} onChange={setTab} />

        {tab === 'Groups' && <Button title="＋ New group" kind="gold" onPress={() => setShowNew(true)} />}
        {tab === 'Q&A' && <Button title="＋ Ask a question" kind="gold" onPress={() => setShowAsk(true)} />}

        {tab === 'Groups' && (data.groups.length ? data.groups.map(g => (
          <Card key={g.id} style={{ gap: 6 }}>
            <Text style={styles.cardTitle}>{g.name}</Text>
            <Text style={styles.meta}>{[g.course, g.subject, g.university].filter(Boolean).join(' · ')}</Text>
            {!!g.description && <Text style={styles.body} numberOfLines={2}>{g.description}</Text>}
            <View style={styles.row}>
              <Text style={[styles.meta, { flexShrink: 1 }]}>👥 {g.members_count} members</Text>
              <View style={{ flex: 1, minWidth: 8 }} />
              <Button title={g.joined ? 'Joined ✓' : 'Join'} small kind={g.joined ? 'cream' : 'gold'} onPress={() => toggleJoin(g)} />
            </View>
          </Card>
        )) : <Empty text="No study groups yet." />)}

        {tab === 'Q&A' && (data.questions.length ? data.questions.map(qn => (
          <Pressable key={qn.id} onPress={() => router.push(`/question/${qn.id}`)}>
            <Card style={{ gap: 5 }}>
              <Text style={styles.cardTitle}>{qn.title}</Text>
              {!!qn.body && <Text style={styles.body} numberOfLines={2}>{qn.body}</Text>}
              <Text style={styles.meta}>{qn.author?.name ?? 'Student'}{qn.course ? ` · ${qn.course}` : ''} · {qn.answers_count} answers · {qn.time}</Text>
            </Card>
          </Pressable>
        )) : <Empty text="No questions yet — ask the first one." />)}

        {tab === 'Partners' && (data.partners.length ? data.partners.map(p => (
          <Card key={p.id} style={styles.rowCard}>
            <Avatar uri={p.avatar} name={p.name} size={46} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.cardTitle} numberOfLines={1}>{p.name}</Text>
              <Text style={styles.meta} numberOfLines={2}>{[p.course, p.university].filter(Boolean).join(' · ')}</Text>
            </View>
          </Card>
        )) : <Empty text="No study partners match your course yet — fill in your profile." />)}
      </ScrollView>

      <Modal visible={showNew} transparent animationType="slide" onRequestClose={() => setShowNew(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={styles.modalBg} onPress={() => setShowNew(false)}>
            <Pressable style={[styles.modalCard, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
              <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10 }}>
                <Text style={styles.modalTitle}>New study group</Text>
                <Input placeholder="Group name *" value={nf.name} onChangeText={v => setNf(p => ({ ...p, name: v }))} />
                <Input placeholder="Course (e.g. BSc CS)" value={nf.course} onChangeText={v => setNf(p => ({ ...p, course: v }))} />
                <Input placeholder="Subject" value={nf.subject} onChangeText={v => setNf(p => ({ ...p, subject: v }))} />
                <Input placeholder="What do you study together?" value={nf.description} onChangeText={v => setNf(p => ({ ...p, description: v }))} multiline />
                <View style={styles.pubRow}>
                  <Pressable onPress={() => setIsPublic(p => !p)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                    <View style={[styles.checkbox, isPublic && { backgroundColor: Colors.gold, borderColor: Colors.gold }]}>{isPublic && <Text style={{ color: Colors.tealDeep, fontWeight: '900' }}>✓</Text>}</View>
                    <Text style={styles.pubText}>Public — anyone can join</Text>
                  </Pressable>
                  <Pressable onPress={() => setShowPubInfo(p => !p)} hitSlop={8} accessibilityLabel="What does private mean?" style={styles.pubInfoBtn}>
                    <Text style={styles.pubInfoI}>i</Text>
                  </Pressable>
                </View>
                {showPubInfo && (
                  <Text style={styles.pubInfoTxt}>Private groups don't show up in search or the list. There's no invite option yet, so for now it's just you.</Text>
                )}
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                  <Button title="Cancel" kind="ghost" onPress={() => setShowNew(false)} />
                  <Button title={creating ? 'Creating…' : 'Create group'} kind="gold" onPress={createGroup} />
                </View>
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={showAsk} transparent animationType="slide" onRequestClose={() => setShowAsk(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={styles.modalBg} onPress={() => setShowAsk(false)}>
            <Pressable style={[styles.modalCard, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
              <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10 }}>
                <Text style={styles.modalTitle}>Ask the class</Text>
                <Input placeholder="Question title *" value={aq.title} onChangeText={v => setAq(p => ({ ...p, title: v }))} />
                <Input placeholder="Details *" value={aq.body} onChangeText={v => setAq(p => ({ ...p, body: v }))} multiline />
                <Input placeholder="Course (e.g. BSc CS)" value={aq.course} onChangeText={v => setAq(p => ({ ...p, course: v }))} />
                <Input placeholder="Subject" value={aq.subject} onChangeText={v => setAq(p => ({ ...p, subject: v }))} />
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                  <Button title="Cancel" kind="ghost" onPress={() => setShowAsk(false)} />
                  <Button title={asking ? 'Posting…' : 'Post question'} kind="gold" onPress={askQuestion} />
                </View>
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  title: { color: Colors.cream, fontSize: 24, fontWeight: '800' },
  campusBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(245,184,0,0.12)', borderWidth: 1, borderColor: 'rgba(245,184,0,0.4)',
    borderRadius: Radius.pill, paddingHorizontal: 14, paddingVertical: 9,
  },
  campusBarTxt: { color: Colors.cream, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  campusBarName: { color: Colors.gold, fontWeight: '800' },
  campusBarHint: { color: Colors.muted, fontSize: 10.5, marginLeft: 'auto', flexShrink: 0 },
  searchRow: { flexDirection: 'row', gap: 8 },
  cardTitle: { fontSize: 15.5, fontWeight: '800', color: Colors.ink },
  meta: { fontSize: 12, color: 'rgba(26,46,44,0.6)', fontWeight: '600' },
  body: { fontSize: 13, color: 'rgba(26,46,44,0.75)' },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: Colors.cream, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, padding: 18, paddingBottom: 0, maxHeight: '92%' },
  modalTitle: { fontSize: 18, fontWeight: '800', color: Colors.ink, marginBottom: 2 },
  pubRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: 'rgba(26,46,44,0.35)', alignItems: 'center', justifyContent: 'center' },
  pubText: { fontSize: 13, fontWeight: '700', color: Colors.ink },
  pubInfoBtn: { width: 18, height: 18, borderRadius: 9, backgroundColor: 'rgba(11,61,58,0.12)', alignItems: 'center', justifyContent: 'center' },
  pubInfoI: { fontSize: 11, fontWeight: '900', color: Colors.tealDeep, fontStyle: 'italic' },
  pubInfoTxt: { fontSize: 12, color: 'rgba(26,46,44,0.6)', lineHeight: 17, paddingHorizontal: 2, marginTop: -2 },
});
