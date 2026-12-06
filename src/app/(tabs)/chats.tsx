import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { useSharedValue } from 'react-native-reanimated';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { Avatar, Card, Empty, Header, Segmented } from '@/components/ui';
import MenuSheet from '@/components/MenuSheet';
import { showAlert } from '@/lib/alert';
import { Colors } from '@/constants/theme';

export default function Chats() {
  const { user } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState('Chats');
  const [d, setD] = useState<{ conversations: any[]; groups: any[] }>({ conversations: [], groups: [] });
  const [refreshing, setRefreshing] = useState(false);
  const [delTarget, setDelTarget] = useState<{ kind: 'conversation' | 'event'; id: number; name: string } | null>(null);
  const scrollY = useSharedValue(0);

  const load = useCallback(async () => {
    try { setD(await api.get('/conversations')); } catch {}
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const confirmDelete = () => {
    const t = delTarget; setDelTarget(null);
    if (!t) return;
    showAlert(`Delete "${t.name}"?`, 'This removes the chat and its history for you. It will reappear if a new message arrives.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            if (t.kind === 'conversation') await api.post(`/chat/${t.id}`, { do: 'clear' });
            else await api.post(`/events/${t.id}/chat`, { do: 'hide' });
            setD((old) => t.kind === 'conversation'
              ? { ...old, conversations: old.conversations.filter((c) => c.id !== t.id) }
              : { ...old, groups: old.groups.filter((g) => g.id !== t.id) });
          } catch (e: any) { showAlert('Couldn’t delete', e instanceof ApiError ? e.firstError() : e?.message); }
        },
      },
    ]);
  };

  const convRow = ({ item: c }: { item: any }) => (
    <Pressable
      onPress={() => router.push(`/chat/${c.id}`)}
      onLongPress={() => setDelTarget({ kind: 'conversation', id: c.id, name: c.other?.name ?? 'Conversation' })}
      delayLongPress={350}
    >
      <Card style={styles.rowCard}>
        <Avatar uri={c.other?.avatar} name={c.other?.name ?? '?'} size={50} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[styles.name, { flexShrink: 1 }]} numberOfLines={1}>{c.other?.name ?? 'Conversation'}</Text>
            <View style={{ flex: 1 }} />
            <Text style={styles.time}>{c.last_message?.time ?? ''}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={styles.preview} numberOfLines={1}>
              {c.last_message ? `${c.last_message.sender_id === user?.id ? 'You: ' : ''}${c.last_message.body}` : 'Say hi 👋'}
            </Text>
            {c.unread > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{c.unread}</Text></View>}
            {c.muted ? <Text style={{ fontSize: 11 }}> 🔇</Text> : null}
          </View>
        </View>
      </Card>
    </Pressable>
  );

  const groupRow = ({ item: g }: { item: any }) => (
    <Pressable
      onPress={() => router.push(`/event-chat/${g.id}`)}
      onLongPress={() => setDelTarget({ kind: 'event', id: g.id, name: g.name })}
      delayLongPress={350}
    >
      <Card style={styles.rowCard}>
        <View style={styles.groupAvatar}><Text style={{ fontSize: 22 }}>🎉</Text></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.name} numberOfLines={1}>{g.name}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={styles.preview} numberOfLines={1}>
              {g.last_message ?? (g.is_host ? `You host · Event ${g.starts_at}` : `Event ${g.starts_at}`)}
            </Text>
            {g.unread > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{g.unread}</Text></View>}
          </View>
        </View>
      </Card>
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Header user={user} scrollY={scrollY} />
      <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={styles.title}>Messages</Text>
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => router.push('/new-chat')} style={styles.newChatBtn} hitSlop={8}>
            <Text style={styles.newChatText}>＋ New</Text>
          </Pressable>
        </View>
        <Segmented options={['Chats', 'Groups']} value={tab} onChange={setTab} />
      </View>
      <FlatList
        data={tab === 'Chats' ? d.conversations : d.groups}
        keyExtractor={x => String(x.id)}
        renderItem={tab === 'Chats' ? convRow : groupRow}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.gold} />}
        onScroll={(e) => scrollY.set(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        ListEmptyComponent={<Empty text={tab === 'Chats' ? 'No chats yet — find someone on People and say hi.' : 'No event group chats yet — join an event to open its chat.'} />}
      />

      <MenuSheet
        visible={!!delTarget} onClose={() => setDelTarget(null)}
        title={delTarget?.name}
        items={[{ icon: '🗑', label: 'Delete chat', destructive: true, onPress: confirmDelete }]}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  title: { color: Colors.cream, fontSize: 24, fontWeight: '800' },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 15.5, fontWeight: '800', color: Colors.ink },
  time: { fontSize: 11, color: 'rgba(26,46,44,0.45)', fontWeight: '600' },
  preview: { fontSize: 13, color: 'rgba(26,46,44,0.6)', flexShrink: 1 },
  badge: { backgroundColor: Colors.gold, borderRadius: 999, minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, marginLeft: 6 },
  badgeText: { color: Colors.tealDeep, fontSize: 11, fontWeight: '800' },
  groupAvatar: { width: 50, height: 50, borderRadius: 25, backgroundColor: Colors.teal, alignItems: 'center', justifyContent: 'center' },
  newChatBtn: { backgroundColor: Colors.gold, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  newChatText: { color: Colors.tealDeep, fontWeight: '800', fontSize: 13 },
});
