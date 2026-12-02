import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { api, API_BASE } from '@/lib/api';
import { Avatar, Button, Input } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';

const media = (p?: string | null) => (p ? (p.startsWith('http') ? p : API_BASE + p) : null);

function Bubble({ m, mine }: { m: any; mine: boolean }) {
  if (m.deleted) {
    return (
      <View style={[styles.bubble, mine ? styles.mine : styles.theirs, { opacity: 0.6 }]}>
        <Text style={[styles.bubbleText, { fontStyle: 'italic', color: Colors.muted }]}>🚫 This message was deleted</Text>
      </View>
    );
  }
  return (
    <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
      {!!m.reply && (
        <View style={styles.replyBox}>
          <Text style={styles.replyName}>{m.reply.name}</Text>
          <Text style={styles.replyBody} numberOfLines={1}>{m.reply.body || '📎 attachment'}</Text>
        </View>
      )}
      {!!m.attachment && media(m.attachment) && m.attachment_kind === 'image' && !m.view_once && (
        <Image source={{ uri: media(m.attachment)! }} style={styles.attachImg} />
      )}
      {!!m.attachment && m.view_once && (
        <Text style={styles.bubbleText}>{m.consumed_at ? '📷 View-once photo (opened)' : '📷 View-once photo'}</Text>
      )}
      {!!m.attachment && m.attachment_kind !== 'image' && !m.view_once && (
        <Text style={styles.bubbleText}>📎 {m.attachment_name || 'Attachment'}</Text>
      )}
      {!!m.body && <Text style={styles.bubbleText}>{m.body}</Text>}
      <View style={styles.metaRow}>
        <Text style={styles.meta}>{m.time}{m.edited ? ' · edited' : ''}</Text>
        {mine && <Text style={[styles.ticks, m.status === 'read' && { color: '#0f7bb8' }]}>{m.status === 'sent' ? '✓' : '✓✓'}</Text>}
      </View>
    </View>
  );
}

export default function ChatThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [msgs, setMsgs] = useState<any[]>([]);
  const [typing, setTyping] = useState(false);
  const [presence, setPresence] = useState<{ online: boolean; lastSeen: string | null }>({ online: false, lastSeen: null });
  const [draft, setDraft] = useState('');
  const [other, setOther] = useState<any>(null);
  const [sending, setSending] = useState(false);
  const lastId = useRef(0);
  const list = useRef<FlatList>(null);

  const merge = (rows: any[], updates: Record<string, any>) => {
    setMsgs(prev => {
      const map = new Map(prev.map(m => [m.id, m]));
      for (const m of rows) map.set(m.id, m);
      for (const [mid, u] of Object.entries(updates)) {
        const cur = map.get(+mid);
        if (cur) map.set(+mid, { ...cur, status: u.status ?? cur.status, edited: u.edited ?? cur.edited, deleted: u.deleted ?? cur.deleted, body: u.deleted ? '' : (u.body ?? cur.body) });
      }
      return [...map.values()].sort((a, b) => a.id - b.id);
    });
  };

  const poll = useCallback(async () => {
    try {
      const after = lastId.current ? `?after=${lastId.current}` : '';
      const d = await api.get(`/chat/${id}${after}`);
      if (d.messages?.length) lastId.current = d.messages[d.messages.length - 1].id;
      merge(d.messages ?? [], d.updates ?? {});
      setTyping(!!d.typing);
      if (d.presence) setPresence(d.presence);
      if (!other && d.other) setOther(d.other);
    } catch {}
  }, [id, other]);

  useEffect(() => {
    poll();
    const t = setInterval(poll, 4000);
    return () => clearInterval(t);
  }, [poll]);

  // pull the other party from the conversations list once
  useEffect(() => {
    api.get('/conversations').then(d => {
      const c = (d.conversations ?? []).find((x: any) => String(x.id) === String(id));
      if (c?.other) setOther(c.other);
    }).catch(() => {});
  }, [id]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setDraft('');
    try {
      const d = await api.post(`/chat/${id}`, { do: 'send', body });
      // server returns the created message — merge immediately
      if (d.message) { lastId.current = Math.max(lastId.current, d.message.id); merge([d.message], {}); }
    } catch {
      setDraft(body); // restore on failure
    } finally { setSending(false); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
        <Avatar uri={media(other?.avatar)} name={other?.name} size={38} />
        <View style={{ flex: 1 }}>
          <Text style={styles.headName} numberOfLines={1}>{other?.name ?? 'Chat'}</Text>
          <Text style={styles.headSub}>{typing ? 'typing…' : presence.online ? 'online' : presence.lastSeen ? `last seen ${presence.lastSeen}` : ''}</Text>
        </View>
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }} keyboardVerticalOffset={0}>
        <FlatList
          ref={list}
          data={msgs}
          keyExtractor={m => String(m.id)}
          contentContainerStyle={{ padding: 14, gap: 6 }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          renderItem={({ item }) => (
            <View style={{ alignSelf: item.sender_id === user?.id ? 'flex-end' : 'flex-start', maxWidth: '80%' }}>
              <Bubble m={item} mine={item.sender_id === user?.id} />
            </View>
          )}
        />
        {typing && <Text style={styles.typingTag}>typing…</Text>}
        <View style={styles.composer}>
          <Input style={{ flex: 1 }} placeholder="Write a message…" value={draft} onChangeText={setDraft} onSubmitEditing={send} returnKeyType="send" />
          <Button title="Send" small onPress={send} disabled={!draft.trim() || sending} />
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
  bubble: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
  mine: { backgroundColor: Colors.gold, borderBottomRightRadius: 4 },
  theirs: { backgroundColor: Colors.cream, borderBottomLeftRadius: 4 },
  bubbleText: { color: Colors.tealDeep, fontSize: 14.5 },
  replyBox: { backgroundColor: 'rgba(11,61,58,0.08)', borderLeftWidth: 3, borderLeftColor: Colors.gold, borderRadius: 6, padding: 6 },
  replyName: { fontSize: 11, fontWeight: '800', color: Colors.teal },
  replyBody: { fontSize: 12, color: 'rgba(26,46,44,0.6)' },
  metaRow: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 4 },
  meta: { fontSize: 10, color: 'rgba(26,46,44,0.5)' },
  ticks: { fontSize: 10, color: 'rgba(26,46,44,0.6)', fontWeight: '700' },
  attachImg: { width: 200, height: 150, borderRadius: 10 },
  typingTag: { color: Colors.muted, fontSize: 12, paddingHorizontal: 16, paddingBottom: 4, fontStyle: 'italic' },
  composer: { flexDirection: 'row', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: 'rgba(247,244,232,0.12)', backgroundColor: Colors.teal },
});
