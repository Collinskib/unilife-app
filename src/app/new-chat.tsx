import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { Avatar, Empty, Input } from '@/components/ui';
import { Colors } from '@/constants/theme';

export default function NewChat() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState<number | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = async (term: string) => {
    setLoading(true);
    try {
      setPeople(await api.get(`/people?scope=all&include_followed=1${term ? `&q=${encodeURIComponent(term)}` : ''}`));
    } catch {}
    finally { setLoading(false); }
  };
  useEffect(() => { search(''); }, []);
  const onChange = (t: string) => {
    setQ(t);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => search(t.trim()), 350);
  };

  const open = async (p: any) => {
    if (starting) return;
    setStarting(p.id);
    try {
      const r = await api.post(`/people/${p.id}/dm`);
      router.replace(`/chat/${r.id}`);
    } catch { setStarting(null); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.topRow}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.back}>←</Text>
        </Pressable>
        <Text style={styles.title}>New chat</Text>
      </View>
      <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
        <Input
          placeholder="Search students…"
          value={q}
          onChangeText={onChange}
          autoFocus
          returnKeyType="search"
        />
      </View>
      <FlatList
        data={people}
        keyExtractor={x => String(x.id)}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Empty text={loading ? 'Searching…' : 'Nobody matches — try another name.'} />}
        renderItem={({ item: p }) => (
          <Pressable onPress={() => open(p)} disabled={starting !== null} style={({ pressed }) => pressed && { opacity: 0.85 }}>
            <View style={styles.rowCard}>
              <Avatar uri={p.avatar} name={p.name} size={48} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {[p.course, p.university].filter(Boolean).join(' · ') || p.username}
                </Text>
              </View>
              <Text style={styles.chatGlyph}>{starting === p.id ? '…' : '💬'}</Text>
            </View>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  back: { color: Colors.cream, fontSize: 22, fontWeight: '800' },
  title: { color: Colors.cream, fontSize: 22, fontWeight: '800' },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.cream, borderRadius: 16, padding: 12 },
  name: { fontSize: 15.5, fontWeight: '800', color: Colors.ink },
  meta: { fontSize: 12, color: 'rgba(26,46,44,0.6)', fontWeight: '600' },
  chatGlyph: { fontSize: 18 },
});
