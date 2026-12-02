import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { Button, Input } from '@/components/ui';
import { Colors } from '@/constants/theme';

export default function EventChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [msgs, setMsgs] = useState<any[]>([]);
  const [title, setTitle] = useState('Event chat');
  const [pinned, setPinned] = useState<any>(null);
  const [draft, setDraft] = useState('');
  const [denied, setDenied] = useState(false);
  const lastId = useRef(0);
  const list = useRef<FlatList>(null);

  const merge = (rows: any[], updates: Record<string, any>) => {
    setMsgs(prev => {
      const map = new Map(prev.map(m => [m.id, m]));
      for (const m of rows) map.set(m.id, m);
      for (const [mid, u] of Object.entries(updates)) {
        const cur = map.get(+mid);
        if (cur) map.set(+mid, { ...cur, deleted: u.deleted ?? cur.deleted, edited: u.edited ?? cur.edited, pinned: u.pinned ?? cur.pinned, body: u.deleted ? '' : (u.body ?? cur.body) });
      }
      return [...map.values()].sort((a, b) => a.id - b.id);
    });
  };

  const poll = useCallback(async () => {
    try {
      const after = lastId.current ? `?after=${lastId.current}` : '';
      const d = await api.get(`/events/${id}/chat${after}`);
      if (d.messages?.length) lastId.current = d.messages[d.messages.length - 1].id;
      merge(d.messages ?? [], d.updates ?? {});
      if (d.event_title) setTitle(d.event_title);
      setPinned(d.pinned ?? null);
      setDenied(false);
    } catch (e: any) {
      if (e?.status === 403) setDenied(true);
    }
  }, [id]);

  useEffect(() => {
    poll();
    const t = setInterval(poll, 5000);
    return () => clearInterval(t);
  }, [poll]);

  useEffect(() => { api.get(`/events/${id}`).then(e => setTitle(e.title)).catch(() => {}); }, [id]);

  const send = async () => {
    const body = draft.trim();
    if (!body) return;
    setDraft('');
    try {
      const d = await api.post(`/events/${id}/chat`, { do: 'send', body });
      if (d.message) { lastId.current = Math.max(lastId.current, d.message.id); merge([d.message], {}); }
    } catch { setDraft(body); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headName} numberOfLines={1}>{title}</Text>
          <Text style={styles.headSub}>Event group chat</Text>
        </View>
        <Pressable onPress={() => router.push(`/event/${id}`)}><Text style={styles.headLink}>Event ›</Text></Pressable>
      </View>
      {!!pinned && (
        <View style={styles.pinBar}><Text style={styles.pinText} numberOfLines={1}>📌 {pinned.body}</Text></View>
      )}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <FlatList
          ref={list}
          data={msgs}
          keyExtractor={m => String(m.id)}
          contentContainerStyle={{ padding: 14, gap: 6 }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          renderItem={({ item: m }) => {
            const mine = m.sender_id === user?.id;
            return (
              <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%' }}>
                {!mine && <Text style={styles.senderName}>{m.sender_name}{m.host ? ' · host' : ''}</Text>}
                <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                  {m.deleted
                    ? <Text style={[styles.bubbleText, { fontStyle: 'italic', opacity: 0.6 }]}>🚫 deleted</Text>
                    : <Text style={styles.bubbleText}>{m.body}</Text>}
                  <Text style={styles.meta}>{m.time}{m.edited ? ' · edited' : ''}{m.pinned ? ' 📌' : ''}</Text>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={<Text style={styles.empty}>{denied ? 'Only the host and people going can read this chat — RSVP first.' : 'No messages yet — say hi!'}</Text>}
        />
        <View style={styles.composer}>
          <Input style={{ flex: 1 }} placeholder={denied ? 'RSVP to join the chat' : 'Message the group…'} value={draft} onChangeText={setDraft} onSubmitEditing={send} editable={!denied} />
          <Button title="Send" small onPress={send} disabled={!draft.trim() || denied} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(247,244,232,0.12)' },
  back: { color: Colors.gold, fontSize: 30, fontWeight: '700', marginTop: -4 },
  headName: { color: Colors.cream, fontWeight: '800', fontSize: 15.5 },
  headSub: { color: Colors.muted, fontSize: 11.5 },
  headLink: { color: Colors.gold, fontWeight: '700', fontSize: 13 },
  pinBar: { backgroundColor: 'rgba(245,184,0,0.15)', paddingHorizontal: 14, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: 'rgba(245,184,0,0.3)' },
  pinText: { color: Colors.gold, fontSize: 12.5, fontWeight: '600' },
  senderName: { color: Colors.gold, fontSize: 11, fontWeight: '700', marginLeft: 8, marginBottom: 2 },
  bubble: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, gap: 3 },
  mine: { backgroundColor: Colors.gold, borderBottomRightRadius: 4 },
  theirs: { backgroundColor: Colors.cream, borderBottomLeftRadius: 4 },
  bubbleText: { color: Colors.tealDeep, fontSize: 14.5 },
  meta: { fontSize: 10, color: 'rgba(26,46,44,0.5)', alignSelf: 'flex-end' },
  composer: { flexDirection: 'row', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: 'rgba(247,244,232,0.12)' },
  empty: { color: Colors.muted, textAlign: 'center', marginTop: 60, fontSize: 13.5, paddingHorizontal: 30 },
});
