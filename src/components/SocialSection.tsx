// FB-style social section for a profile: stories rail (24h), post composer,
// and the posts feed with likes/comments. Works for own profile (is_me)
// and other people's profiles.
import React, { useEffect, useState } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import { api, apiUploadField, ApiError } from '@/lib/api';
import { Avatar, Button, Card } from '@/components/ui';
import ImageEditor from '@/components/ImageEditor';
import { Colors, Radius } from '@/constants/theme';

function PostVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; });
  return <VideoView player={player} style={styles.video} contentFit="cover" nativeControls />;
}

export default function SocialSection({ person, me }: { person: any; me: any }) {
  const [posts, setPosts] = useState<any[]>(person.posts ?? []);
  const [stories, setStories] = useState<any[]>(person.stories ?? []);
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [video, setVideo] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [editUri, setEditUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [storyIdx, setStoryIdx] = useState<number | null>(null);
  const [openComments, setOpenComments] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const pendingPostPhoto = React.useRef<any>(null);
  const isMe = !!person.is_me;

  const patchPost = (id: number, fn: (p: any) => any) => setPosts(ps => ps.map(p => p.id === id ? fn(p) : p));

  const pickStoryImage = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    if (!r.canceled && r.assets[0]) setEditUri(r.assets[0].uri);
  };
  const pickStoryVideo = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 0.9 });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    try {
      await apiUploadField('/stories', { uri: a.uri, name: a.fileName ?? 'story.mp4', type: a.mimeType ?? 'video/mp4' }, 'media', { media_type: 'video' });
      const fresh = await api.get(`/people/${person.id}`);
      setStories(fresh.stories ?? []);
    } catch (e) { Alert.alert('Could not post story', e instanceof ApiError ? e.firstError() : 'Try again.'); }
  };
  const onStoryEdited = async (uri: string) => {
    setEditUri(null);
    try {
      const ext = uri.split('.').pop()?.split('?')[0] ?? 'jpg';
      await apiUploadField('/stories', { uri, name: `story.${ext}`, type: ext === 'png' ? 'image/png' : 'image/jpeg' }, 'media', { media_type: 'image' });
      const fresh = await api.get(`/people/${person.id}`);
      setStories(fresh.stories ?? []);
    } catch (e) { Alert.alert('Could not post story', e instanceof ApiError ? e.firstError() : 'Try again.'); }
  };

  const submitPost = async () => {
    if (!body.trim() && !photo && !video) return;
    setBusy(true);
    const fields = { body: body.trim() || undefined };
    try {
      let r;
      if (photo) r = await apiUploadField('/posts', photo, 'images[]', fields);
      else if (video) r = await apiUploadField('/posts', video, 'video', fields);
      else r = await api.post('/posts', fields);
      if (r.post) setPosts(ps => [r.post, ...ps]);
      setBody(''); setPhoto(null); setVideo(null);
    } catch (e) {
      Alert.alert('Could not post', e instanceof ApiError ? e.firstError() : 'Try again.');
    } finally { setBusy(false); }
  };

  const pickPostPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    setEditUri(a.uri); // reuse the cropper; flag via pendingPostPhoto
    pendingPostPhoto.current = { uri: a.uri, name: a.fileName ?? 'photo.jpg', type: a.mimeType ?? 'image/jpeg' };
  };
  const onEditDone = async (uri: string) => {
    const pending = pendingPostPhoto.current;
    setEditUri(null);
    if (pending) {
      const ext = uri.split('.').pop()?.split('?')[0] ?? 'jpg';
      setPhoto({ uri, name: pending.name.replace(/\.\w+$/, `.${ext}`), type: pending.type });
      setVideo(null);
      pendingPostPhoto.current = null;
    } else {
      await onStoryEdited(uri);
    }
  };

  const pickPostVideo = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 0.9 });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    setVideo({ uri: a.uri, name: a.fileName ?? 'video.mp4', type: a.mimeType ?? 'video/mp4' });
    setPhoto(null);
  };

  const like = async (p: any) => {
    patchPost(p.id, x => ({ ...x, liked: !x.liked, likes_count: x.likes_count + (x.liked ? -1 : 1) }));
    try { await api.post(`/posts/${p.id}/like`); } catch { patchPost(p.id, x => ({ ...x, liked: p.liked, likes_count: p.likes_count })); }
  };
  const addComment = async (p: any) => {
    if (!comment.trim()) return;
    try {
      const r = await api.post(`/posts/${p.id}/comments`, { body: comment.trim() });
      patchPost(p.id, x => ({ ...x, comments: [...(x.comments ?? []), r.comment] }));
      setComment('');
    } catch {}
  };
  const delPost = (p: any) => Alert.alert('Delete post?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => { await api.del(`/posts/${p.id}`).catch(() => {}); setPosts(ps => ps.filter(x => x.id !== p.id)); } },
  ]);

  return (
    <View style={{ gap: 12 }}>
      {/* Stories rail */}
      {(stories.length > 0 || isMe) && (
        <Card style={{ paddingVertical: 12 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 4 }}>
            {isMe && (
              <Pressable onPress={() => Alert.alert('Add story', undefined, [
                { text: 'Photo', onPress: pickStoryImage },
                { text: 'Video', onPress: pickStoryVideo },
                { text: 'Cancel', style: 'cancel' },
              ])} style={styles.storyCell}>
                <View style={[styles.storyRing, { borderStyle: 'dashed', borderColor: Colors.ink + '55', alignItems: 'center', justifyContent: 'center' }]}>
                  <Text style={{ fontSize: 22, color: Colors.ink + '88' }}>+</Text>
                </View>
                <Text style={styles.storyName} numberOfLines={1}>Your story</Text>
              </Pressable>
            )}
            {stories.map((s, i) => (
              <Pressable key={s.id} onPress={() => setStoryIdx(i)} style={styles.storyCell}>
                <View style={styles.storyRing}>
                  {s.media_type === 'image'
                    ? <Image source={{ uri: s.media }} style={styles.storyThumb} />
                    : <><Avatar uri={s.user?.avatar} name={s.user?.name ?? '?'} size={52} /><Text style={styles.storyPlay}>▶</Text></>}
                </View>
                <Text style={styles.storyName} numberOfLines={1}>{s.is_mine ? 'You' : (s.user?.name ?? '').split(' ')[0]}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </Card>
      )}

      {/* Composer */}
      {isMe && (
        <Card style={{ gap: 10 }}>
          <TextInput value={body} onChangeText={setBody} placeholder={`What's on your mind, ${(me?.name ?? 'there').split(' ')[0]}?`} multiline style={styles.composerInput} maxLength={5000} />
          {photo && <Image source={{ uri: photo.uri }} style={styles.preview} />}
          {video && <Text style={styles.meta}>🎬 {video.name}</Text>}
          <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
            <Pressable onPress={pickPostPhoto}><Text style={styles.composerAction}>📷 Photo</Text></Pressable>
            <Pressable onPress={pickPostVideo}><Text style={styles.composerAction}>🎬 Video</Text></Pressable>
            <View style={{ flex: 1 }} />
            <Button title={busy ? 'Posting…' : 'Post'} small kind="gold" onPress={submitPost} />
          </View>
        </Card>
      )}

      {/* Posts */}
      {posts.map(p => (
        <Card key={p.id} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Avatar uri={p.user?.avatar} name={p.user?.name ?? '?'} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={styles.postName} numberOfLines={1}>{p.user?.name}</Text>
              <Text style={styles.meta}>{p.time}</Text>
            </View>
            {p.is_mine && <Pressable onPress={() => delPost(p)} hitSlop={8}><Text style={{ fontSize: 18, color: Colors.ink + '55' }}>×</Text></Pressable>}
          </View>
          {!!p.body && <Text style={styles.postBody}>{p.body}</Text>}
          {!!p.images?.length && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {p.images.map((u: string, i: number) => (
                <Image key={i} source={{ uri: u }} style={styles.postImg} />
              ))}
            </ScrollView>
          )}
          {!!p.video && <PostVideo uri={p.video} />}
          <View style={{ flexDirection: 'row', gap: 18, paddingTop: 4, borderTopWidth: 1, borderTopColor: Colors.ink + '12' }}>
            <Pressable onPress={() => like(p)}><Text style={[styles.action, p.liked && { color: '#d33' }]}>{p.liked ? '♥' : '♡'} {p.likes_count}</Text></Pressable>
            <Pressable onPress={() => setOpenComments(openComments === p.id ? null : p.id)}><Text style={styles.action}>💬 {p.comments?.length ?? 0}</Text></Pressable>
          </View>
          {openComments === p.id && (
            <View style={{ gap: 6 }}>
              {(p.comments ?? []).map((c: any) => (
                <View key={c.id} style={{ flexDirection: 'row', gap: 8 }}>
                  <Text style={styles.commentText}><Text style={{ fontWeight: '800' }}>{c.user?.name}: </Text>{c.body}</Text>
                  {c.is_mine && <Pressable onPress={async () => { await api.del(`/posts/${p.id}/comments/${c.id}`).catch(() => {}); patchPost(p.id, x => ({ ...x, comments: x.comments.filter((y: any) => y.id !== c.id) })); }} hitSlop={6}><Text style={{ color: Colors.ink + '44' }}>×</Text></Pressable>}
                </View>
              ))}
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <TextInput value={comment} onChangeText={setComment} placeholder="Write a comment…" style={styles.commentInput} onSubmitEditing={() => addComment(p)} returnKeyType="send" />
                <Pressable onPress={() => addComment(p)}><Text style={{ color: Colors.teal, fontWeight: '800' }}>Post</Text></Pressable>
              </View>
            </View>
          )}
        </Card>
      ))}
      {posts.length === 0 && !isMe && <Text style={[styles.meta, { textAlign: 'center', paddingVertical: 16 }]}>No posts yet.</Text>}

      <ImageEditor uri={editUri ?? ''} visible={!!editUri} onDone={onEditDone} onCancel={() => { setEditUri(null); pendingPostPhoto.current = null; }} />
      {storyIdx !== null && (
        <StoryViewerWrapper
          stories={stories} index={storyIdx}
          onClose={() => setStoryIdx(null)} onNav={setStoryIdx}
          onDeleted={(id) => setStories(ss => ss.filter(x => x.id !== id))}
          onViewed={(id, n) => setStories(ss => ss.map(x => x.id === id ? { ...x, views_count: n, viewed: true } : x))}
        />
      )}
    </View>
  );
}

// StoryViewer with prev/next navigation across the rail. Records views and,
// for the owner, shows the viewer list and a delete button.
function StoryViewerWrapper({ stories, index, onClose, onNav, onDeleted, onViewed }: {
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
    <Modal visible={!!s} animationType="fade" onRequestClose={onClose}>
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
    </Modal>
  );
}

const styles = StyleSheet.create({
  storyCell: { alignItems: 'center', gap: 4, width: 64 },
  storyRing: { width: 60, height: 60, borderRadius: 30, borderWidth: 2.5, borderColor: Colors.gold, padding: 3, backgroundColor: Colors.cream, overflow: 'hidden' },
  storyThumb: { width: '100%', height: '100%', borderRadius: 27 },
  storyPlay: { position: 'absolute', color: '#fff', fontSize: 14, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 },
  storyName: { fontSize: 11, fontWeight: '700', color: Colors.ink },
  composerInput: { backgroundColor: Colors.cream, borderRadius: Radius.md, padding: 10, minHeight: 70, textAlignVertical: 'top', color: Colors.ink, fontSize: 14 },
  composerAction: { color: Colors.teal, fontWeight: '800', fontSize: 13 },
  preview: { width: '100%', height: 160, borderRadius: Radius.md, backgroundColor: Colors.tealLight },
  postName: { fontSize: 14, fontWeight: '800', color: Colors.ink },
  postBody: { fontSize: 14, color: Colors.ink, lineHeight: 20 },
  postImg: { width: 220, height: 220, borderRadius: Radius.md, backgroundColor: Colors.tealLight },
  video: { width: '100%', height: 220, borderRadius: Radius.md, backgroundColor: '#000' },
  action: { fontSize: 13, fontWeight: '700', color: 'rgba(26,46,44,0.6)' },
  commentText: { flex: 1, fontSize: 13, color: Colors.ink },
  commentInput: { flex: 1, backgroundColor: Colors.cream, borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 7, fontSize: 13, color: Colors.ink },
  meta: { fontSize: 12, color: 'rgba(26,46,44,0.55)', fontWeight: '600' },
  viewer: { flex: 1, backgroundColor: '#000' },
  viewerTop: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  viewerName: { color: '#fff', fontWeight: '800', flex: 1 },
  viewerTime: { color: 'rgba(255,255,255,0.6)', fontSize: 12 },
  viewerClose: { color: '#fff', fontSize: 26, lineHeight: 26 },
  viewerMedia: { flex: 1, width: '100%' },
  viewerNav: { height: 60 },
  viewerList: { marginHorizontal: 12, marginBottom: 8, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: Radius.md, padding: 10, maxHeight: 220 },
  viewerListEmpty: { color: 'rgba(255,255,255,0.55)', fontSize: 13, textAlign: 'center', paddingVertical: 8 },
  viewerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  viewerRowName: { flex: 1, color: '#fff', fontSize: 13, fontWeight: '700' },
  viewerRowTime: { color: 'rgba(255,255,255,0.45)', fontSize: 11 },
});
