// Full-screen story viewer modal with prev/next nav. Records views via
// POST /stories/{id}/view; owners get a viewers list and delete button.
import React, { useEffect, useState } from 'react';
import { Alert, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { api } from '@/lib/api';
import { Avatar } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';

function PostVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; });
  return <VideoView player={player} style={styles.video} contentFit="cover" nativeControls />;
}

export function StoryViewerModal({ stories, index, onClose, onNav, onDeleted, onViewed }: {
  stories: any[]; index: number; onClose: () => void; onNav: (i: number) => void;
  onDeleted: (id: number) => void; onViewed: (id: number, n: number) => void;
}) {
  const s = stories[index];
  return (
    <Modal visible={!!s} animationType="fade" onRequestClose={onClose}>
      {s && <StoryViewer key={s.id} s={s} stories={stories} index={index} onClose={onClose} onNav={onNav} onDeleted={onDeleted} onViewed={onViewed} />}
    </Modal>
  );
}

function StoryViewer({ s, stories, index, onClose, onNav, onDeleted, onViewed }: {
  s: any; stories: any[]; index: number; onClose: () => void; onNav: (i: number) => void;
  onDeleted: (id: number) => void; onViewed: (id: number, n: number) => void;
}) {
  const [views, setViews] = useState<number | null>(s.views_count ?? null);
  const [showViewers, setShowViewers] = useState(false);
  const [viewers, setViewers] = useState<any[] | null>(null);
  const [viewerBusy, setViewerBusy] = useState(false);

  useEffect(() => {
    if (s.viewed) return;
    api.post(`/stories/${s.id}/view`)
      .then((r: any) => { const n = r?.views_count ?? 0; setViews(n); onViewed(s.id, n); })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openViewers = async () => {
    if (viewers) { setShowViewers(v => !v); return; }
    setViewerBusy(true);
    try {
      const r = await api.get(`/stories/${s.id}/viewers`);
      setViewers(r.viewers ?? []);
      setShowViewers(true);
    } catch {} finally { setViewerBusy(false); }
  };

  const deleteStory = () => Alert.alert('Delete story?', 'This can\'t be undone.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try { await api.del(`/stories/${s.id}`); onDeleted(s.id); onClose(); } catch {}
    }},
  ]);

  return (
    <View style={styles.viewer}>
      <View style={styles.viewerTop}>
        <Text style={styles.viewerName} numberOfLines={1}>{s?.user?.name ?? ''}</Text>
        <Text style={styles.viewerTime}>{s?.time}</Text>
        {s?.is_mine && views !== null && <Text style={styles.viewerTime}>👁 {views}</Text>}
        <Pressable onPress={onClose} hitSlop={10}><Text style={styles.viewerClose}>×</Text></Pressable>
      </View>
      <Pressable style={{ flex: 1, justifyContent: 'center' }} onPress={() => { if (index < stories.length - 1) onNav(index + 1); else onClose(); }}>
        {s?.media_type === 'video'
          ? <PostVideo uri={s.media} />
          : s ? <Image source={{ uri: s.media }} style={styles.viewerMedia} resizeMode="contain" /> : null}
      </Pressable>
      {showViewers && viewers && (
        <View style={styles.viewerList}>
          {viewers.length === 0 && <Text style={styles.viewerListEmpty}>No views yet</Text>}
          {viewers.map((v: any) => (
            <View key={v.id} style={styles.viewerRow}>
              <Avatar uri={v.avatar} name={v.name ?? '?'} size={30} />
              <Text style={styles.viewerRowName} numberOfLines={1}>{v.name}</Text>
              <Text style={styles.viewerRowTime}>{v.viewed_at ? String(v.viewed_at).slice(0, 16).replace('T', ' ') : ''}</Text>
            </View>
          ))}
        </View>
      )}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12 }}>
        <Pressable onPress={() => index > 0 && onNav(index - 1)} disabled={index === 0}><Text style={{ color: index === 0 ? Colors.ink + '33' : Colors.gold, fontWeight: '800' }}>‹ Prev</Text></Pressable>
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
          {s?.is_mine && (
            <>
              <Pressable onPress={openViewers} disabled={viewerBusy}>
                <Text style={{ color: Colors.gold, fontWeight: '800' }}>{viewerBusy ? '…' : '👁 Viewers'}</Text>
              </Pressable>
              <Pressable onPress={deleteStory}><Text style={{ color: '#ff8a8a', fontWeight: '800' }}>Delete</Text></Pressable>
            </>
          )}
          <Pressable onPress={() => index < stories.length - 1 ? onNav(index + 1) : onClose()}><Text style={{ color: Colors.gold, fontWeight: '800' }}>{index < stories.length - 1 ? 'Next ›' : 'Done'}</Text></Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  viewer: { flex: 1, backgroundColor: '#000' },
  viewerTop: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  viewerName: { color: '#fff', fontWeight: '800', flex: 1 },
  viewerTime: { color: 'rgba(255,255,255,0.6)', fontSize: 12 },
  viewerClose: { color: '#fff', fontSize: 26, lineHeight: 26 },
  viewerMedia: { flex: 1, width: '100%' },
  viewerList: { marginHorizontal: 12, marginBottom: 8, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: Radius.md, padding: 10, maxHeight: 220 },
  viewerListEmpty: { color: 'rgba(255,255,255,0.55)', fontSize: 13, textAlign: 'center', paddingVertical: 8 },
  viewerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  viewerRowName: { flex: 1, color: '#fff', fontSize: 13, fontWeight: '700' },
  viewerRowTime: { color: 'rgba(255,255,255,0.45)', fontSize: 11 },
  video: { width: '100%', height: 220, borderRadius: Radius.md, backgroundColor: '#000' },
});
