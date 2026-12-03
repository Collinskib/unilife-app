import React, { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { useCampus } from '@/lib/campus';
import { Avatar, Button, Card, Empty, Header, Input, Segmented } from '@/components/ui';
import { Colors } from '@/constants/theme';

export default function Study() {
  const { user } = useAuth();
  const [tab, setTab] = useState('Groups');
  const [data, setData] = useState<{ groups: any[]; questions: any[]; partners: any[] }>({ groups: [], questions: [], partners: [] });
  const [q, setQ] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const campus = useCampus();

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

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Header user={user} />
      <ScrollView style={{ flex: 1 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.gold} />} contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Text style={styles.title}>Study</Text>
        <View style={styles.searchRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Input placeholder="Search groups & questions…" value={q} onChangeText={setQ} onSubmitEditing={() => load(q)} returnKeyType="search" />
          </View>
          <Button title="Go" small onPress={() => load(q)} />
        </View>
        <Segmented options={['Groups', 'Q&A', 'Partners']} value={tab} onChange={setTab} />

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
          <Card key={qn.id} style={{ gap: 5 }}>
            <Text style={styles.cardTitle}>{qn.title}</Text>
            {!!qn.body && <Text style={styles.body} numberOfLines={2}>{qn.body}</Text>}
            <Text style={styles.meta}>{qn.author}{qn.course ? ` · ${qn.course}` : ''} · {qn.answers_count} answers · {qn.time}</Text>
          </Card>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  title: { color: Colors.cream, fontSize: 24, fontWeight: '800' },
  searchRow: { flexDirection: 'row', gap: 8 },
  cardTitle: { fontSize: 15.5, fontWeight: '800', color: Colors.ink },
  meta: { fontSize: 12, color: 'rgba(26,46,44,0.6)', fontWeight: '600' },
  body: { fontSize: 13, color: 'rgba(26,46,44,0.75)' },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
