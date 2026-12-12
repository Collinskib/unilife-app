import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import Animated, {
  interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring,
} from 'react-native-reanimated';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import type { SharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurTargetView, BlurView } from 'expo-blur';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { Avatar, Empty, Header, Segmented } from '@/components/ui';
import MenuSheet from '@/components/MenuSheet';
import { haptic, PressableScale } from '@/components/motion';
import { showAlert } from '@/lib/alert';
import { Colors, Radius, Shadows } from '@/constants/theme';

// Soft coral revealed behind a swiped row — reads destructive without shouting.
const DELETE_BG = '#D95F52';
const ACTION_WIDTH = 92;

// Delete panel behind the row. The icon scales in with swipe progress so the
// action feels earned as the threshold approaches, not just revealed.
function DeleteAction({ progress, onPress }: { progress: SharedValue<number>; onPress: () => void }) {
  const anim = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.35], [0, 1], 'clamp'),
    transform: [{ scale: interpolate(progress.get(), [0, 1], [0.55, 1], 'clamp') }],
  }));
  return (
    <Pressable onPress={onPress} style={styles.deleteAction} accessibilityLabel="Delete chat" accessibilityRole="button">
      <Animated.View style={[{ alignItems: 'center', gap: 3 }, anim]}>
        <Text style={{ fontSize: 20 }}>🗑</Text>
        <Text style={styles.deleteActionText}>Delete</Text>
      </Animated.View>
    </Pressable>
  );
}

// One swipeable row wrapper — swipe left reveals Delete; releasing past the
// threshold opens the panel (haptic at the catch), short swipes spring home.
function SwipeRow({ children, onDelete }: { children: React.ReactNode; onDelete: () => void }) {
  const ref = useRef<SwipeableMethods>(null);
  const renderRightActions = useCallback((progress: SharedValue<number>) => (
    <DeleteAction progress={progress} onPress={() => { ref.current?.close(); onDelete(); }} />
  ), [onDelete]);
  return (
    <ReanimatedSwipeable
      ref={ref}
      friction={1.15}
      rightThreshold={36}
      overshootRight={false}
      renderRightActions={renderRightActions}
      onSwipeableWillOpen={() => haptic.light()}
      containerStyle={styles.swipeContainer}
    >
      {children}
    </ReanimatedSwipeable>
  );
}

// Cascade-in wrapper: translateY 20 → 0 + fade, 40ms apart per row. The parent
// enables it only for the load window so rows don't bounce while ordinary
// scrolling recycles them. Only the first screenful staggers — past that the
// delay would just feel laggy.
function EnteringRow({ index, active, children }: { index: number; active: boolean; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const run = active && !reduced;
  const progress = useSharedValue(run ? 0 : 1);
  useEffect(() => {
    if (run) progress.set(withDelay(Math.min(index, 8) * 40, withSpring(1, { duration: 280, dampingRatio: 0.85 })));
    // Mount-only: refresh/focus must not replay rows that are already visible.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const anim = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateY: interpolate(progress.get(), [0, 1], [20, 0]) }],
  }));
  return <Animated.View style={[anim, styles.rowWrap]}>{children}</Animated.View>;
}

function UnreadBadge({ count }: { count: number }) {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>{count}</Text>
    </View>
  );
}

export default function Chats() {
  const { user } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState('Chats');
  const [d, setD] = useState<{ conversations: any[]; groups: any[] }>({ conversations: [], groups: [] });
  const [refreshing, setRefreshing] = useState(false);
  const [entranceActive, setEntranceActive] = useState(false);
  const [delTarget, setDelTarget] = useState<{ kind: 'conversation' | 'event'; id: number; name: string } | null>(null);
  const scrollY = useSharedValue(0);
  const listBlurTarget = useRef<ComponentRef<typeof View> | null>(null);
  const [ctrlH, setCtrlH] = useState(116);
  const entranceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await api.get('/conversations');
      setD(next);
      setEntranceActive(true);
      if (entranceTimer.current) clearTimeout(entranceTimer.current);
      entranceTimer.current = setTimeout(() => setEntranceActive(false), 900);
    } catch {}
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => () => {
    if (entranceTimer.current) clearTimeout(entranceTimer.current);
  }, []);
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

  const convRow = ({ item: c, index }: { item: any; index: number }) => {
    const unread = c.unread > 0;
    const lm = c.last_message;
    const mine = lm?.sender_id === user?.id;
    const isMedia = !!lm?.body?.startsWith('📎');
    return (
      <EnteringRow index={index} active={entranceActive}>
        <SwipeRow onDelete={() => setDelTarget({ kind: 'conversation', id: c.id, name: c.other?.name ?? 'Conversation' })}>
          <PressableScale
            onPress={() => router.push(`/chat/${c.id}`)}
            onLongPress={() => setDelTarget({ kind: 'conversation', id: c.id, name: c.other?.name ?? 'Conversation' })}
            delayLongPress={350}
            scaleTo={0.985}
            style={[styles.rowCard, unread && styles.rowCardUnread]}
          >
            <Avatar uri={c.other?.avatar} name={c.other?.name ?? '?'} size={56} ring />
            <View style={styles.rowText}>
              <View style={styles.rowTopLine}>
                <Text style={[styles.name, unread ? styles.nameUnread : styles.nameRead]} numberOfLines={1}>
                  {c.other?.name ?? 'Conversation'}
                </Text>
                <Text style={styles.time}>{lm?.time ?? ''}</Text>
              </View>
              <View style={styles.rowBottomLine}>
                <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={1}>
                  {lm ? (
                    <>
                      {mine && <Text style={styles.youPrefix}>You: </Text>}
                      <Text style={isMedia && styles.mediaPreview}>{lm.body}</Text>
                    </>
                  ) : 'Say hi 👋'}
                </Text>
                {unread ? <UnreadBadge count={c.unread} /> : null}
                {c.muted ? <Text style={styles.mutedIcon}>🔇</Text> : null}
              </View>
            </View>
          </PressableScale>
        </SwipeRow>
      </EnteringRow>
    );
  };

  const groupRow = ({ item: g, index }: { item: any; index: number }) => {
    const unread = g.unread > 0;
    const isMedia = !!g.last_message?.startsWith('📎');
    return (
      <EnteringRow index={index} active={entranceActive}>
        <SwipeRow onDelete={() => setDelTarget({ kind: 'event', id: g.id, name: g.name })}>
          <PressableScale
            onPress={() => router.push(`/event-chat/${g.id}`)}
            onLongPress={() => setDelTarget({ kind: 'event', id: g.id, name: g.name })}
            delayLongPress={350}
            scaleTo={0.985}
            style={[styles.rowCard, unread && styles.rowCardUnread]}
          >
            <View style={styles.groupAvatarRing}>
              <View style={styles.groupAvatar}><Text style={{ fontSize: 22 }}>🎉</Text></View>
            </View>
            <View style={styles.rowText}>
              <View style={styles.rowTopLine}>
                <Text style={[styles.name, unread ? styles.nameUnread : styles.nameRead]} numberOfLines={1}>{g.name}</Text>
                <Text style={styles.time}>{g.starts_at ?? ''}</Text>
              </View>
              <View style={styles.rowBottomLine}>
                <Text style={[styles.preview, unread && styles.previewUnread, isMedia && styles.mediaPreview]} numberOfLines={1}>
                  {g.last_message ?? (g.is_host ? `You host · Event ${g.starts_at}` : `Event ${g.starts_at}`)}
                </Text>
                {unread ? <UnreadBadge count={g.unread} /> : null}
                {g.muted ? <Text style={styles.mutedIcon}>🔇</Text> : null}
              </View>
            </View>
          </PressableScale>
        </SwipeRow>
      </EnteringRow>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Header user={user} scrollY={scrollY} campusPicker={false} />
      <View style={styles.listShell}>
        <BlurTargetView ref={listBlurTarget} style={styles.blurTarget}>
          <FlatList
            data={tab === 'Chats' ? d.conversations : d.groups}
            keyExtractor={x => String(x.id)}
            renderItem={tab === 'Chats' ? convRow : groupRow}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.gold} />}
            onScroll={(e) => scrollY.set(e.nativeEvent.contentOffset.y)}
            scrollEventThrottle={16}
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: ctrlH + 14, paddingBottom: 16 }}
            ListEmptyComponent={<Empty text={tab === 'Chats' ? 'No chats yet — find someone on People and say hi.' : 'No event group chats yet — join an event to open its chat.'} />}
          />
        </BlurTargetView>
        <View style={styles.floatingControls} onLayout={(e) => setCtrlH(e.nativeEvent.layout.height)}>
          <BlurView
            blurTarget={listBlurTarget}
            blurMethod="dimezisBlurViewSdk31Plus"
            intensity={30}
            tint="default"
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
          />
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.headerScrim]} />
          <View style={styles.controlsContent}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={styles.title}>Messages</Text>
              <View style={{ flex: 1 }} />
              <PressableScale
                onPress={() => { haptic.light(); router.push('/new-chat'); }}
                scaleTo={0.95}
                hitSlop={8}
                accessibilityLabel="Start a new chat"
                style={styles.newChatBtn}
              >
                <Text style={styles.newChatText}>＋ New</Text>
              </PressableScale>
            </View>
            <Segmented options={['Chats', 'Groups']} value={tab} onChange={setTab} />
          </View>
        </View>
      </View>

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
  listShell: { flex: 1, position: 'relative' },
  blurTarget: { flex: 1 },
  floatingControls: {
    position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10,
    overflow: 'hidden', borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(247,244,232,0.12)',
  },
  headerScrim: { backgroundColor: 'rgba(11,61,58,0.55)' },
  controlsContent: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: 10 },

  // rows — cards float on the teal with air around them
  rowWrap: { marginBottom: 12 },
  swipeContainer: { borderRadius: Radius.lg, overflow: 'hidden' },
  rowCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: Colors.cream, borderRadius: Radius.lg, padding: 13,
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(26,46,44,0.06)',
    ...Shadows.cardSoft,
  },
  rowCardUnread: { backgroundColor: '#FCFAF2' },
  rowText: { flex: 1, minWidth: 0, gap: 3 },
  rowTopLine: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  rowBottomLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },

  // read vs unread typography — unread rows carry weight so they scan first
  name: { fontSize: 15.5, lineHeight: 20, color: Colors.ink, flex: 1, minWidth: 0 },
  nameUnread: { fontWeight: '800' },
  nameRead: { fontWeight: '500' },
  preview: { fontSize: 13, lineHeight: 18, fontWeight: '400', color: 'rgba(26,46,44,0.55)', flex: 1, minWidth: 0 },
  previewUnread: { fontWeight: '600', color: 'rgba(26,46,44,0.8)' },
  youPrefix: { fontWeight: '600', color: 'rgba(26,46,44,0.45)' },
  mediaPreview: { fontStyle: 'italic', color: 'rgba(26,46,44,0.5)' },
  time: { fontSize: 11.5, lineHeight: 20, color: Colors.ink, opacity: 0.5, fontWeight: '600', flexShrink: 0 },
  mutedIcon: { fontSize: 11 },

  // unread badge — a perfect glowing gold circle
  badge: {
    backgroundColor: Colors.gold, minWidth: 22, height: 22, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6,
    shadowColor: '#F5B800', shadowOpacity: 0.5, shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 }, elevation: 3,
  },
  badgeText: { color: Colors.tealDeep, fontSize: 11.5, fontWeight: '800' },

  // group avatar — gold ring matching the image/initial avatars
  groupAvatarRing: {
    width: 56, height: 56, borderRadius: 28,
    borderWidth: 2, borderColor: Colors.gold,
    alignItems: 'center', justifyContent: 'center',
  },
  groupAvatar: {
    width: 48, height: 48, borderRadius: 24, backgroundColor: Colors.teal,
    alignItems: 'center', justifyContent: 'center',
  },

  // revealed delete action
  deleteAction: {
    width: ACTION_WIDTH, backgroundColor: DELETE_BG,
    alignItems: 'center', justifyContent: 'center',
  },
  deleteActionText: { color: '#fff', fontSize: 11.5, fontWeight: '800', letterSpacing: 0.2 },

  newChatBtn: {
    backgroundColor: Colors.gold, borderRadius: Radius.pill,
    paddingHorizontal: 14, paddingVertical: 7,
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.35)',
    ...Shadows.glowGold,
  },
  newChatText: { color: Colors.tealDeep, fontWeight: '800', fontSize: 13 },
});
