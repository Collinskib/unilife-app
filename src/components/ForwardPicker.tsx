import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { Avatar } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';

export type ForwardTarget = { type: 'conversation' | 'event'; id: number; title: string; sub?: string };

// Chat picker for forwarding messages — lists your DM conversations and
// event group chats, with a filter box. Fetches /conversations on open.
export default function ForwardPicker({ visible, onClose, onPick, excludeConversationId, excludeEventId }: {
  visible: boolean;
  onClose: () => void;
  onPick: (t: ForwardTarget) => void;
  excludeConversationId?: number;
  excludeEventId?: number;
}) {
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [targets, setTargets] = useState<ForwardTarget[] | null>(null);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    api.get('/conversations').then((d) => {
      if (!alive) return;
      const list: ForwardTarget[] = [
        ...(d.conversations ?? [])
          .filter((c: any) => c.id !== excludeConversationId)
          .map((c: any) => ({ type: 'conversation' as const, id: c.id, title: c.other?.name ?? 'Conversation', sub: c.last_message?.body })),
        ...(d.groups ?? [])
          .filter((g: any) => g.id !== excludeEventId)
          .map((g: any) => ({ type: 'event' as const, id: g.id, title: g.name, sub: `Group · ${g.starts_at ?? ''}` })),
      ];
      setTargets(list);
      setError(false);
    }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [visible, reloadKey, excludeConversationId, excludeEventId]);

  const filtered = (targets ?? []).filter((t) => !q || t.title.toLowerCase().includes(q.toLowerCase()));
  const retry = () => { setTargets(null); setError(false); setReloadKey((k) => k + 1); };
  const close = () => { setQ(''); onClose(); };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <View style={s.safe}>
        <View style={s.head}>
          <Pressable onPress={close} hitSlop={10}><Text style={s.close}>✕</Text></Pressable>
          <Text style={s.title}>Forward to</Text>
          <View style={{ width: 30 }} />
        </View>
        <View style={s.searchWrap}>
          <TextInput
            style={s.search} value={q} onChangeText={setQ}
            placeholder="Search chats…" placeholderTextColor="rgba(26,46,44,0.4)"
            autoCapitalize="none" autoCorrect={false}
          />
        </View>
        <FlatList
          data={filtered}
          keyExtractor={(t) => `${t.type}-${t.id}`}
          contentContainerStyle={{ padding: 14, gap: 8, paddingBottom: 20 + insets.bottom }}
          ListEmptyComponent={
            targets === null
              ? (error
                ? <View style={s.state}><Text style={s.empty}>Could not load your chats.</Text><Pressable onPress={retry} hitSlop={8}><Text style={s.retry}>Tap to retry</Text></Pressable></View>
                : <View style={s.state}><ActivityIndicator color={Colors.teal} size="large" /><Text style={s.empty}>Loading chats…</Text></View>)
              : <Text style={s.empty}>{targets.length ? 'No chats match.' : 'No chats yet.'}</Text>
          }
          renderItem={({ item: t }) => (
            <Pressable
              style={({ pressed }) => [s.row, pressed && { opacity: 0.75 }]}
              onPress={() => { onPick(t); close(); }}
            >
              {t.type === 'conversation'
                ? <Avatar name={t.title} size={42} />
                : <View style={s.groupIcon}><Text style={{ fontSize: 18 }}>🎉</Text></View>}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.rowTitle} numberOfLines={1}>{t.title}</Text>
                {!!t.sub && <Text style={s.rowSub} numberOfLines={1}>{t.sub}</Text>}
              </View>
              <Text style={s.chev}>›</Text>
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.cream },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 54, paddingBottom: 10 },
  close: { fontSize: 22, color: Colors.teal, fontWeight: '700' },
  title: { fontSize: 17, fontWeight: '800', color: Colors.ink },
  searchWrap: { paddingHorizontal: 14, paddingBottom: 8 },
  search: {
    backgroundColor: '#fff', borderRadius: Radius.pill, paddingHorizontal: 16, paddingVertical: 10,
    fontSize: 14, color: Colors.ink, borderWidth: 1, borderColor: Colors.line,
  },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#fff', borderRadius: Radius.md, padding: 12,
    borderWidth: 1, borderColor: Colors.line,
  },
  groupIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: Colors.teal, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 15, fontWeight: '800', color: Colors.ink },
  rowSub: { fontSize: 12, color: 'rgba(26,46,44,0.55)', marginTop: 1 },
  chev: { fontSize: 22, color: 'rgba(26,46,44,0.3)' },
  empty: { textAlign: 'center', color: 'rgba(26,46,44,0.5)', marginTop: 40, fontWeight: '600' },
  state: { alignItems: 'center', gap: 12, marginTop: 48 },
  retry: { color: Colors.teal, fontWeight: '800', fontSize: 14 },
});
